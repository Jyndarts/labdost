/** Pure money and date rules (no database), so they are easy to test. Money is in paisa. */

export type PlanPricing = {
  monthlyPricePaisa: number; invoicesPerMonth: number; minMonths: number; maxMonths: number;
  discounts: Record<string, number>; topupPricePaisa: number; topupPackSize: number;
};

export function termPrice(plan: PlanPricing, months: number) {
  if (!Number.isInteger(months) || months < plan.minMonths || months > plan.maxMonths) {
    throw new Error('INVALID_MONTHS');
  }
  const discountPct = plan.discounts[String(months)] ?? 0;
  const gross = plan.monthlyPricePaisa * months;
  const price = Math.round((gross * (100 - discountPct)) / 100);
  return { pricePaisa: price, discountPct, invoices: plan.invoicesPerMonth * months };
}

export function topupPrice(plan: Pick<PlanPricing, 'topupPricePaisa' | 'topupPackSize'>, packs: number) {
  if (!Number.isInteger(packs) || packs < 1 || packs > 100) throw new Error('INVALID_PACKS');
  const invoices = packs * plan.topupPackSize;
  return { invoices, pricePaisa: invoices * plan.topupPricePaisa };
}

/** Adds calendar months, keeping the day where possible (31 Jan + 1 month = 28/29 Feb, not 3 Mar). */
export function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime());
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, lastDay));
  return r;
}
