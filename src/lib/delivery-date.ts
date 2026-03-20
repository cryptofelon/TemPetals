import { getDeliveryDates } from "../services/florist.js";

/**
 * Get the earliest available delivery date for a zip code.
 * If a preferred date is provided (YYYY-MM-DD), validate and use it.
 * Returns date in YYYY-MM-DD format (for provider placeorder)
 * and MM/DD/YYYY format (for display).
 */
export async function resolveDeliveryDate(
  zipcode: string,
  preferredDate?: string
): Promise<{ apiDate: string; displayDate: string } | null> {
  const dates = await getDeliveryDates(zipcode);
  if (!dates || dates.length === 0) return null;

  if (preferredDate) {
    // Convert YYYY-MM-DD to MM/DD/YYYY for comparison
    const [y, m, d] = preferredDate.split("-");
    const mmddyyyy = `${m}/${d}/${y}`;
    if (dates.includes(mmddyyyy)) {
      return { apiDate: preferredDate, displayDate: mmddyyyy };
    }
    // Preferred date not available, fall through to earliest
  }

  // Use earliest available
  const earliest = dates[0]; // MM/DD/YYYY
  const [m, d, y] = earliest.split("/");
  return {
    apiDate: `${y}-${m}-${d}`,
    displayDate: earliest,
  };
}
