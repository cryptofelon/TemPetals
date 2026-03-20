import type { Occasion, Budget, ProviderProduct } from "../types.js";
import { getProducts } from "../services/florist.js";

// ── Occasion → provider category ─────────────────────────────

const OCCASION_CATEGORY: Record<Occasion, string> = {
  birthday: "an",
  anniversary: "an",
  love: "lr",
  thank_you: "ty",
  get_well: "gw",
  sympathy: "sy",
  congratulations: "ty",
  just_because: "bs",
  apology: "lr",
};

// ── Budget → price range ─────────────────────────────────────────

const BUDGET_RANGE: Record<Budget, [number, number]> = {
  small: [40, 75],
  medium: [75, 110],
  large: [110, 160],
  premium: [160, 999],
};

// ── Pick a product ───────────────────────────────────────────────

export async function pickProduct(
  occasion: Occasion,
  budget: Budget
): Promise<ProviderProduct | null> {
  const category = OCCASION_CATEGORY[occasion] || "bs";
  const [minPrice, maxPrice] = BUDGET_RANGE[budget];

  // Fetch a good batch of products
  const products = await getProducts(category, 50, 1);

  // Filter to budget range, exclude balloons (they have "Balloon" in the name)
  let matches = products.filter(
    (p) =>
      p.PRICE >= minPrice &&
      p.PRICE <= maxPrice &&
      !p.NAME.toLowerCase().includes("balloon")
  );

  // If no exact match, try expanding range upward
  if (matches.length === 0) {
    matches = products.filter(
      (p) =>
        p.PRICE >= minPrice &&
        p.PRICE <= maxPrice + 30 &&
        !p.NAME.toLowerCase().includes("balloon")
    );
  }

  // If still nothing, just get cheapest non-balloon
  if (matches.length === 0) {
    matches = products
      .filter((p) => !p.NAME.toLowerCase().includes("balloon"))
      .sort((a, b) => a.PRICE - b.PRICE)
      .slice(0, 5);
  }

  if (matches.length === 0) return null;

  // Pick a random one from the matches for variety
  const idx = Math.floor(Math.random() * matches.length);
  return matches[idx];
}
