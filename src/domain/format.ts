const euros = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

/** 12.5 -> "12,50 €" */
export function eur(value: number): string {
  return euros.format(value);
}

/** Accepts "1,5", "1.5" and " 2 ". Null when there is no number. */
export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s/g, '').replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return Number.parseFloat(text);
}
