import { Hono } from "hono";
import { logger } from "hono/logger";
import { cors } from "hono/cors";
import { Mppx, tempo } from "mppx/hono";
import { orderRoutes, processOrder } from "./routes/order.js";
import { pickProduct } from "./lib/product-picker.js";
import { calculatePrice, type PricingResult } from "./lib/pricing.js";
import type { OrderRequest, ProviderProduct } from "./types.js";

const app = new Hono();

// Middleware
app.use("*", logger());
app.use("*", cors());

// Serve llms.txt and SKILL.md
app.get("/llms.txt", async (c) => {
  const text = await Bun.file(new URL("../public/llms.txt", import.meta.url).pathname).text();
  return c.text(text);
});

app.get("/SKILL.md", async (c) => {
  const text = await Bun.file(new URL("../public/SKILL.md", import.meta.url).pathname).text();
  return c.text(text);
});

// Mount non-MPP routes (health, products, delivery-dates, test)
app.route("/", orderRoutes);

// ── MPP Setup ────────────────────────────────────────────────────

const recipientAddress = process.env.TEMPO_RECIPIENT_ADDRESS;
const currency = process.env.TEMPO_CURRENCY || "0x20c0000000000000000000000000000000000000";
const tempoNetwork = process.env.TEMPO_NETWORK || "mainnet"; // "testnet" or "mainnet"
const chainId = tempoNetwork === "testnet" ? 42431 : 4217;

if (!recipientAddress) {
  console.warn("⚠️  TEMPO_RECIPIENT_ADDRESS not set — MPP payments disabled, /order will 501");
}

// In-flight order cache: store product/pricing between 402 challenge and credential retry
const orderCache = new Map<string, { body: OrderRequest; product: ProviderProduct; pricing: PricingResult }>();

const secretKey = process.env.MPP_SECRET_KEY;

if (recipientAddress && !secretKey) {
  console.warn("⚠️  MPP_SECRET_KEY not set — generate one with: openssl rand -hex 32");
}

if (recipientAddress && secretKey) {
  const isTestnet = tempoNetwork === "testnet";
  const mppx = Mppx.create({
    secretKey,
    methods: [
      tempo({
        currency: currency as `0x${string}`,
        recipient: recipientAddress as `0x${string}`,
        ...(isTestnet ? { testnet: true } : {}),
      }),
    ],
  });

  app.post(
    "/order",
    // Pre-process: pick product, calculate price, cache for after payment
    async (c, next) => {
      const body = await c.req.json<OrderRequest>();

      const occasion = body.occasion || "just_because";
      const budget = body.budget || "medium";
      const product = await pickProduct(occasion, budget);

      if (!product) {
        return c.json({ error: "No products available for this occasion and budget" }, 404);
      }

      const pricing = await calculatePrice(
        product.CODE,
        product.PRICE,
        body.recipient?.zipcode || "10001"
      );

      // Cache by a key derived from the request
      const cacheKey = `${body.recipient?.name}-${body.recipient?.zipcode}-${product.CODE}`;
      orderCache.set(cacheKey, { body, product, pricing });

      // Clean old cache entries (keep last 100)
      if (orderCache.size > 100) {
        const firstKey = orderCache.keys().next().value;
        if (firstKey) orderCache.delete(firstKey);
      }

      // Store for downstream middleware
      c.set("chargeAmount" as any, pricing.totalCharge.toFixed(2));
      c.set("productName" as any, product.NAME);
      c.set("recipientName" as any, body.recipient?.name || "recipient");
      c.set("cacheKey" as any, cacheKey);

      await next();
    },
    // MPP charge
    async (c, next) => {
      const amount = c.get("chargeAmount" as any) as string;
      const productName = c.get("productName" as any) as string;
      const recipientName = c.get("recipientName" as any) as string;

      const handler = mppx.charge({
        amount,
        decimals: 2,
        description: `TemPetals: ${productName} for ${recipientName}`,
      });

      return handler(c, next);
    },
    // Order handler (after successful payment)
    async (c) => {
      const body = await c.req.json<OrderRequest>();
      const cacheKey = c.get("cacheKey" as any) as string;
      const cached = orderCache.get(cacheKey);

      const result = await processOrder(body, cached ? { product: cached.product, pricing: cached.pricing } : undefined);

      // Clean up cache
      if (cacheKey) orderCache.delete(cacheKey);

      return c.json(result, result.status === "confirmed" ? 200 : 400);
    }
  );
} else {
  app.post("/order", (c) => c.json({ error: "MPP payments not configured — set TEMPO_RECIPIENT_ADDRESS and MPP_SECRET_KEY" }, 501));
}

// ── Start ────────────────────────────────────────────────────────

const port = parseInt(process.env.PORT || "3456");

// ── Startup validation ───────────────────────────────────────────

async function validateConfig() {
  console.log(`🌸 TemPetals starting on port ${port}`);
  console.log(`   Tempo: ${tempoNetwork} (chain ${chainId})`);

  // Check env vars
  const missing: string[] = [];
  if (!process.env.FLORIST_API_URL) missing.push("FLORIST_API_URL");
  if (!process.env.FLORIST_CDN_URL) missing.push("FLORIST_CDN_URL");
  if (!process.env.FLORIST_API_KEY) missing.push("FLORIST_API_KEY");
  if (!process.env.FLORIST_API_PASSWORD) missing.push("FLORIST_API_PASSWORD");
  if (!process.env.FLORIST_CC) missing.push("FLORIST_CC");

  if (missing.length > 0) {
    console.error(`   ❌ Missing env vars: ${missing.join(", ")}`);
    process.exit(1);
  }

  // Validate florist provider credentials with a real API call
  try {
    const { getDeliveryDates } = await import("./services/florist.js");
    const dates = await getDeliveryDates("10001");
    if (dates.length > 0) {
      console.log(`   ✅ Flower provider: connected (${dates.length} delivery dates available)`);
    } else {
      console.error("   ❌ Flower provider: connected but no delivery dates returned");
      process.exit(1);
    }
  } catch (e: any) {
    console.error(`   ❌ Flower provider: connection failed — ${e.message}`);
    process.exit(1);
  }

  // Validate CC config is valid JSON
  try {
    const cc = JSON.parse(process.env.FLORIST_CC!);
    if (!cc.type || !cc.ccnum || !cc.cvv2 || !cc.expmonth || !cc.expyear) {
      console.error("   ❌ FLORIST_CC: missing required fields (type, ccnum, cvv2, expmonth, expyear)");
      process.exit(1);
    }
    console.log(`   ✅ Payment card: configured (${cc.type} ending ${String(cc.ccnum).slice(-4)})`);
  } catch {
    console.error("   ❌ FLORIST_CC: invalid JSON");
    process.exit(1);
  }

  // MPP status
  if (recipientAddress && secretKey) {
    console.log(`   ✅ MPP: enabled (${recipientAddress.slice(0, 8)}...)`);
  } else if (recipientAddress && !secretKey) {
    console.warn("   ⚠️  MPP: TEMPO_RECIPIENT_ADDRESS set but MPP_SECRET_KEY missing");
  } else {
    console.warn("   ⚠️  MPP: disabled (set TEMPO_RECIPIENT_ADDRESS + MPP_SECRET_KEY to enable)");
  }

  console.log(`   🚀 Ready`);
}

validateConfig();

export default {
  port,
  fetch: app.fetch,
};
