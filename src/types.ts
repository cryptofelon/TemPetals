// ── Order Request (from agent/client) ────────────────────────────

export interface OrderRequest {
  recipient: {
    name: string;
    address: string;
    city: string;
    state: string;
    zipcode: string;
    country?: string;
    phone: string;
    institution?: string;
  };
  occasion: Occasion;
  budget: Budget;
  message?: string;
  delivery_date?: string; // YYYY-MM-DD, auto-picks earliest if omitted
  special_instructions?: string;
}

export type Occasion =
  | "birthday"
  | "anniversary"
  | "love"
  | "thank_you"
  | "get_well"
  | "sympathy"
  | "congratulations"
  | "just_because"
  | "apology";

export type Budget = "small" | "medium" | "large" | "premium";

// ── Florist provider API types ────────────────────────────────────────

export interface ProviderProduct {
  CODE: string;
  NAME: string;
  PRICE: number;
  DESCRIPTION: string;
  DIMENSION: string;
  SMALL: string;
  LARGE: string;
  EXTRALARGE: string;
  SERVICE: string;
  CATEGORIES: { DISPLAY: string; CATEGORY: string }[];
}

export interface ProviderProductsResponse {
  TOTAL: number;
  PRODUCTS: ProviderProduct[];
  CATEGORY: string;
}

export interface ProviderDatesResponse {
  DATES?: string[];
  DATE_AVAILABLE?: boolean;
}

export interface ProviderTotalResponse {
  SUBTOTAL: number;
  ORDERTOTAL: number;
  ORDERNO: number;
  DELIVERYCHARGETOTAL: number;
  TAXTOTAL: number;
  DISCOUNT: number;
  MASTERSERVICECHARGE: string;
  AFFILIATESERVICECHARGE: string;
  // Provider-specific fields (mapped dynamically)
  [key: string]: any;
}

export interface ProviderPlaceOrderResponse {
  ORDERNO?: number;
  STATUS?: string;
  ERROR?: string;
}

// ── Order Response (to agent/client) ─────────────────────────────

export interface OrderResponse {
  status: "confirmed" | "failed";
  order_id: string;
  provider_order_id?: number;
  product: {
    name: string;
    code: string;
    price: number;
    image: string;
  };
  recipient: string;
  delivery_date: string;
  delivery_address: string;
  message: string;
  total_charged: string;
  currency: string;
  error?: string;
}
