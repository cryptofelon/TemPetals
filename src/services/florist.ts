import type {
  ProviderProduct,
  ProviderProductsResponse,
  ProviderDatesResponse,
  ProviderTotalResponse,
  ProviderPlaceOrderResponse,
} from "../types.js";

const BASE_URL = process.env.FLORIST_API_URL;

function getAuth(): string {
  const key = process.env.FLORIST_API_KEY;
  const pass = process.env.FLORIST_API_PASSWORD;
  if (!key || !pass || !BASE_URL) throw new Error("Missing FLORIST_API_URL, FLORIST_API_KEY, or FLORIST_API_PASSWORD env vars");
  return btoa(`${key}:${pass}`);
}

async function apiGet<T>(path: string, params: Record<string, string | number>): Promise<T> {
  const url = new URL(`${BASE_URL}/${path}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }
  const res = await fetch(url.toString(), {
    headers: { Authorization: getAuth() },
  });
  if (!res.ok) throw new Error(`Florist API error: ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

async function apiPost<T>(path: string, body: Record<string, string>): Promise<T> {
  const formData = new URLSearchParams(body);
  const res = await fetch(`${BASE_URL}/${path}`, {
    method: "POST",
    headers: {
      Authorization: getAuth(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formData.toString(),
  });
  if (!res.ok) throw new Error(`Florist API error: ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

// ── Public API ───────────────────────────────────────────────────

export async function getProducts(
  category: string,
  count: number = 20,
  start: number = 1
): Promise<ProviderProduct[]> {
  const data = await apiGet<ProviderProductsResponse>("getproducts", {
    category,
    count,
    start,
  });
  return data.PRODUCTS || [];
}

export async function getProductByCode(code: string): Promise<ProviderProduct | null> {
  const data = await apiGet<ProviderProductsResponse>("getproducts", { code });
  return data.PRODUCTS?.[0] || null;
}

export async function getDeliveryDates(zipcode: string): Promise<string[]> {
  const data = await apiGet<ProviderDatesResponse>("checkdeliverydate", { zipcode });
  return data.DATES || [];
}

export async function checkDeliveryDate(zipcode: string, date: string): Promise<boolean> {
  // date format: MM/DD/YYYY
  const data = await apiGet<ProviderDatesResponse>("checkdeliverydate", { zipcode, date });
  return data.DATE_AVAILABLE === true;
}

export async function getTotal(
  productCode: string,
  price: number,
  recipientZip: string
): Promise<ProviderTotalResponse> {
  const products = JSON.stringify([
    { code: productCode, price, recipient: { zipcode: recipientZip } },
  ]);
  return apiGet<ProviderTotalResponse>("gettotal", {
    products,
    affiliateservicecharge: 0,
    masterservicecharge: 0,
  });
}

export interface PlaceOrderParams {
  product: {
    code: string;
    price: number;
    deliveryDate: string; // YYYY-MM-DD
    cardMessage: string;
    specialInstructions: string;
    recipient: {
      name: string;
      institution: string;
      address1: string;
      address2: string;
      city: string;
      state: string;
      country: string;
      phone: string;
      zipcode: string;
    };
  };
  orderTotal: number;
}

export interface OrderInfoResponse {
  ORDERNO: number;
  SUBTOTAL: number;
  TOTAL: number;
  TAX: number;
  ITEMS: {
    CODE: string;
    NAME: string;
    PRICE: number;
    IMAGE: string;
    DELIVERYDATE: string;
    CARDMSG: string;
    RECIPIENT: {
      NAME: string;
      INSTITUTION: string;
      ADDRESS1: string;
      ADDRESS2: string;
      CITY: string;
      STATE: string;
      COUNTRY: string;
      ZIPCODE: string;
      PHONE: string;
    };
  }[];
  CUSTOMER: Record<string, string>;
}

export async function getOrderInfo(orderNo: number): Promise<OrderInfoResponse> {
  return apiGet<OrderInfoResponse>("getorderinfo", { orderno: orderNo });
}

export async function placeOrder(params: PlaceOrderParams): Promise<ProviderPlaceOrderResponse> {
  const ccInfo = process.env.FLORIST_CC;
  if (!ccInfo) throw new Error("Missing FLORIST_CC env var");

  const customerName = process.env.TEMPETALS_CUSTOMER_NAME || "TemPetals";
  const customerEmail = process.env.TEMPETALS_CUSTOMER_EMAIL || "orders@tempetals.xyz";
  const customerPhone = process.env.TEMPETALS_CUSTOMER_PHONE || "5551234567";

  const customer = JSON.stringify({
    name: customerName,
    address1: "100 Main St",
    address2: "",
    city: "New York",
    state: "NY",
    zipcode: "10001",
    country: "US",
    phone: customerPhone,
    email: customerEmail,
    ip: "0.0.0.0",
  });

  const products = JSON.stringify([
    {
      code: params.product.code,
      price: params.product.price,
      deliverydate: params.product.deliveryDate,
      cardmessage: params.product.cardMessage,
      specialinstructions: params.product.specialInstructions,
      recipient: params.product.recipient,
    },
  ]);

  return apiPost<ProviderPlaceOrderResponse>("placeorder", {
    products,
    customer,
    ccinfo: ccInfo,
    ordertotal: String(params.orderTotal),
  });
}
