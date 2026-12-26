/** Rupees in words people here use. Whole rupees in and out. Safe to import anywhere. */

/** "₹38,00,000", in lakh grouping. */
export const formatRupees = (amount: number): string =>
  `₹${Math.round(amount).toLocaleString('en-IN')}`;

/** "₹38 lakh", "₹1.2 crore", "₹45,000": short, and never rounded to a different figure. */
export function shortRupees(amount: number): string {
  const unit = amount >= 10_000_000 ? 10_000_000 : amount >= 100_000 ? 100_000 : 1;
  const scaled = amount / unit;
  // More than two decimals would have to be rounded, so the full figure is shown instead.
  if (unit === 1 || Math.abs(scaled * 100 - Math.round(scaled * 100)) > 1e-6) {
    return formatRupees(amount);
  }
  return `₹${Number(scaled.toFixed(2))} ${unit === 100_000 ? 'lakh' : 'crore'}`;
}

/** What someone typed as a whole number of rupees: "38,00,000" is 3800000. Null when empty, NaN when not a number. */
export function parseRupees(text: string): number | null {
  const plain = text.replace(/[₹,\s]/g, '');
  if (!plain) return null;
  return /^\d{1,12}$/.test(plain) ? Number(plain) : Number.NaN;
}
