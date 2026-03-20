import { Hono } from "hono";
import type { OrderRequest, OrderResponse } from "../types.js";
import { pickProduct } from "../lib/product-picker.js";
import { calculatePrice, type PricingResult } from "../lib/pricing.js";
import { resolveDeliveryDate } from "../lib/delivery-date.js";
import { placeOrder, getOrderInfo } from "../services/florist.js";
import type { ProviderProduct } from "../types.js";
import { proxyImageUrl } from "../lib/image-url.js";

const orderRoutes = new Hono();

// Non-MPP endpoint for testing the full flow without payment (dev only)
if (process.env.NODE_ENV !== "production") {
  orderRoutes.post("/order/test", async (c) => {
    const body = await c.req.json<OrderRequest>();
    const result = await processOrder(body);
    return c.json(result, result.status === "confirmed" ? 200 : 400);
  });
}

// Health/info
orderRoutes.get("/", (c) => {
  return c.json({
    service: "TemPetals",
    description: "Agent-powered flower delivery via MPP. Send real flowers with a single API call.",
    version: "0.1.0",
    docs: {
      llms_txt: "/llms.txt",
      skill: "/SKILL.md",
    },
    endpoints: {
      "POST /order": "Place a flower delivery order (MPP-gated)",
      "GET /order/:orderId": "Check order status",
      "GET /products": "Browse available products",
      "GET /delivery-dates": "Check delivery dates for a zip code",
    },
  });
});

// Browse products
orderRoutes.get("/products", async (c) => {
  const occasion = (c.req.query("occasion") || "just_because") as any;
  const budget = (c.req.query("budget") || "medium") as any;

  const product = await pickProduct(occasion, budget);
  if (!product) {
    return c.json({ error: "No products found for this occasion/budget" }, 404);
  }

  const pricing = await calculatePrice(
    product.CODE,
    product.PRICE,
    c.req.query("zipcode") || "10001"
  );

  return c.json({
    product: {
      code: product.CODE,
      name: product.NAME,
      price: product.PRICE,
      image: proxyImageUrl(product.LARGE),
      description: product.DESCRIPTION,
    },
    pricing: {
      total_charge: pricing.totalCharge.toFixed(2),
      breakdown: pricing.breakdown,
    },
  });
});

// Image proxy — serves flower images without exposing provider CDN
orderRoutes.get("/images/:code", async (c) => {
  const code = c.req.param("code").replace(/\.(jpg|jpeg|png)$/i, "");
  const size = c.req.query("size") || "large"; // small, large, extralarge
  
  const sizeMap: Record<string, string> = {
    small: "small",
    large: "large",
    extralarge: "hi-res",
  };
  const folder = sizeMap[size] || "large";
  const suffix = size === "small" ? "_t1" : size === "extralarge" ? "_h1" : "_d1";
  const cdnBase = process.env.FLORIST_CDN_URL;
  if (!cdnBase) return c.json({ error: "Image service not configured" }, 500);
  const url = `${cdnBase}/${folder}/${code}${suffix}.jpg`;

  try {
    const res = await fetch(url);
    if (!res.ok) return c.json({ error: "Image not found" }, 404);
    
    const imageBuffer = await res.arrayBuffer();
    return new Response(imageBuffer, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return c.json({ error: "Image not found" }, 404);
  }
});

// Order status lookup
orderRoutes.get("/order/:orderId", async (c) => {
  const orderId = c.req.param("orderId");
  const orderNo = parseInt(orderId);
  if (isNaN(orderNo)) {
    return c.json({ error: "Invalid order ID" }, 400);
  }

  try {
    const info = await getOrderInfo(orderNo);
    const item = info.ITEMS?.[0];

    return c.json({
      order_id: info.ORDERNO,
      status: "placed",
      product: item
        ? {
            name: item.NAME,
            code: item.CODE,
            price: item.PRICE,
            image: proxyImageUrl(item.IMAGE),
          }
        : null,
      recipient: item?.RECIPIENT?.NAME || "",
      delivery_date: item?.DELIVERYDATE || "",
      delivery_address: item
        ? `${item.RECIPIENT.ADDRESS1}${item.RECIPIENT.ADDRESS2 ? ", " + item.RECIPIENT.ADDRESS2 : ""}, ${item.RECIPIENT.CITY}, ${item.RECIPIENT.STATE} ${item.RECIPIENT.ZIPCODE}`
        : "",
      message: item?.CARDMSG || "",
      total: info.TOTAL,
    });
  } catch {
    return c.json({ error: "Order not found" }, 404);
  }
});

// Check delivery dates
orderRoutes.get("/delivery-dates", async (c) => {
  const zipcode = c.req.query("zipcode");
  if (!zipcode) return c.json({ error: "zipcode required" }, 400);

  const date = await resolveDeliveryDate(zipcode);
  if (!date) return c.json({ error: "No delivery dates available for this zip" }, 404);

  return c.json({
    earliest: date.displayDate,
    zipcode,
  });
});

// ── Core order processing logic ──────────────────────────────────

export async function processOrder(
  body: OrderRequest,
  /** Pre-resolved product/pricing to avoid double API calls (from MPP flow) */
  cached?: { product: ProviderProduct; pricing: PricingResult }
): Promise<OrderResponse> {
  // Validate required fields
  if (!body.recipient?.name || !body.recipient?.address || !body.recipient?.zipcode) {
    return errorResponse("Missing required recipient fields: name, address, zipcode", body);
  }

  // 1. Pick a product (use cached if available)
  const occasion = body.occasion || "just_because";
  const budget = body.budget || "medium";
  const product = cached?.product || (await pickProduct(occasion, budget));

  if (!product) {
    return errorResponse("No products available for this occasion and budget", body);
  }

  // 2. Resolve delivery date
  const deliveryDate = await resolveDeliveryDate(body.recipient.zipcode, body.delivery_date);
  if (!deliveryDate) {
    return errorResponse("No delivery dates available for this zip code", body, product);
  }

  // 3. Calculate pricing (use cached if available)
  const pricing = cached?.pricing || await calculatePrice(product.CODE, product.PRICE, body.recipient.zipcode);

  // 4. Parse address into address1/address2
  const addressParts = body.recipient.address.split(",").map((s) => s.trim());
  const address1 = addressParts[0] || "";
  const address2 = addressParts.slice(1).join(", ") || "";

  // 5. Place the order — use exact ORDERTOTAL from gettotal
  const orderResult = await placeOrder({
    product: {
      code: product.CODE,
      price: product.PRICE,
      deliveryDate: deliveryDate.apiDate,
      cardMessage: body.message || "Sent with love via TemPetals 🌸",
      specialInstructions: body.special_instructions || "",
      recipient: {
        name: body.recipient.name,
        institution: body.recipient.institution || "",
        address1,
        address2,
        city: body.recipient.city,
        state: body.recipient.state,
        country: body.recipient.country || "US",
        phone: body.recipient.phone,
        zipcode: body.recipient.zipcode,
      },
    },
    orderTotal: pricing.providerOrderTotal, // exact total from gettotal
  });

  // Check for provider errors
  if (orderResult.ERROR || (orderResult as any).errors) {
    const errors = (orderResult as any).errors || [orderResult.ERROR];
    return errorResponse(`Order failed: ${errors.join(", ")}`, body, product);
  }

  const orderId = `TP-${Date.now().toString(36).toUpperCase()}`;
  const deliveryAddr = `${address1}${address2 ? ", " + address2 : ""}, ${body.recipient.city}, ${body.recipient.state} ${body.recipient.zipcode}`;

  return {
    status: "confirmed",
    order_id: orderId,
    provider_order_id: orderResult.ORDERNO,
    product: {
      name: product.NAME,
      code: product.CODE,
      price: product.PRICE,
      image: proxyImageUrl(product.LARGE),
    },
    recipient: body.recipient.name,
    delivery_date: deliveryDate.displayDate,
    delivery_address: deliveryAddr,
    message: body.message || "Sent with love via TemPetals 🌸",
    total_charged: pricing.totalCharge.toFixed(2),
    currency: "USD",
  };
}

function errorResponse(
  error: string,
  body: OrderRequest,
  product?: ProviderProduct | null
): OrderResponse {
  return {
    status: "failed",
    order_id: "",
    product: product
      ? { name: product.NAME, code: product.CODE, price: product.PRICE, image: proxyImageUrl(product.LARGE) }
      : { name: "", code: "", price: 0, image: "" },
    recipient: body.recipient?.name || "",
    delivery_date: "",
    delivery_address: "",
    message: body.message || "",
    total_charged: "0",
    currency: "USD",
    error,
  };
}

export { orderRoutes };
