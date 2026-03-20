/**
 * Convert a provider image URL to our proxy URL.
 * Input:  provider CDN e.g. C16-4839_d1.jpg
 * Output: /images/C16-4839.jpg
 */
export function proxyImageUrl(providerUrl: string, baseUrl?: string): string {
  // Extract product code from URL like "C16-4839_d1.jpg" or "C16-4839_t1.jpg"
  const match = providerUrl.match(/\/([A-Za-z0-9_-]+?)_[a-z]\d\.\w+$/);
  if (!match) return providerUrl; // fallback to original if can't parse
  
  const code = match[1];
  const base = baseUrl || "";
  return `${base}/images/${code}.jpg`;
}
