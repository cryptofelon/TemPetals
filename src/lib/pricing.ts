import { getTotal } from "../services/florist.js";

const MARGIN_PERCENT = parseFloat(process.env.TEMPETALS_MARGIN_PERCENT || "0.15");
const MIN_MARGIN = parseFloat(process.env.TEMPETALS_MIN_MARGIN || "5");

export interface PricingResult {
  /** Exact order total from provider — pass this to placeOrder */
  providerOrderTotal: number;
  margin: number;
  /** What we charge the agent via MPP (providerOrderTotal + margin) */
  totalCharge: number;
  breakdown: {
    subtotal: number;
    delivery: number;
    service: number;
    tax: number;
  };
}

export async function calculatePrice(
  productCode: string,
  productPrice: number,
  recipientZip: string
): Promise<PricingResult> {
  const total = await getTotal(productCode, productPrice, recipientZip);

  const providerOrderTotal = total.ORDERTOTAL;
  const rawMargin = providerOrderTotal * MARGIN_PERCENT;
  const margin = Math.max(rawMargin, MIN_MARGIN);
  const totalCharge = Math.ceil((providerOrderTotal + margin) * 100) / 100;

  return {
    providerOrderTotal,
    margin: Math.round(margin * 100) / 100,
    totalCharge,
    breakdown: {
      subtotal: total.SUBTOTAL,
      delivery: total.DELIVERYCHARGETOTAL,
      service: parseFloat(total.AFFILIATESERVICECHARGE) + (total.DELIVERYCHARGETOTAL || 0),
      tax: total.TAXTOTAL,
    },
  };
}
