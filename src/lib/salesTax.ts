// Sales tax shown before paying, the same rules as Fair Central
// (base44/shared/salesTax.ts). Fair Central charges its own numbers.

export type TaxSnapshot = { rates: { id: string; name: string; rate: number }[]; included: boolean } | null | undefined;
export type TaxRow = { id: string; name: string; rate: number; included: boolean; amount: number };

const cents = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function computeTax(lines: { amount: number; tax?: TaxSnapshot }[]) {
  const by = new Map<string, { id: string; name: string; rate: number; included: boolean; raw: number }>();
  for (const l of lines) {
    const net = Math.max(0, Number(l.amount) || 0);
    const rates = l.tax?.rates || [];
    const sum = rates.reduce((n, r) => n + (Number(r.rate) || 0), 0);
    if (!rates.length || !(sum > 0) || !(net > 0)) continue;
    const included = !!l.tax?.included;
    const part = included ? net - net / (1 + sum / 100) : 0;
    for (const r of rates) {
      const amount = included ? (part * r.rate) / sum : (net * r.rate) / 100;
      const key = `${r.id}|${r.rate}|${included ? 1 : 0}`;
      const row = by.get(key) || { id: r.id, name: r.name, rate: r.rate, included, raw: 0 };
      row.raw += amount;
      by.set(key, row);
    }
  }
  const taxes: TaxRow[] = [...by.values()].map((r) => ({ id: r.id, name: r.name, rate: r.rate, included: r.included, amount: cents(r.raw) })).filter((r) => r.amount > 0);
  const added = cents(taxes.filter((t) => !t.included).reduce((n, t) => n + t.amount, 0));
  const included = cents(taxes.filter((t) => t.included).reduce((n, t) => n + t.amount, 0));
  return { added, included, taxes };
}

export const rateLabel = (t: { name: string; rate: number }) => `${t.name} ${Number(t.rate).toString()}%`;
