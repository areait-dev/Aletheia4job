// Una retribuzione si mostra e si pubblica solo se è un importo vero: 0 e vuoto valgono "non indicata".
export function positiveAmount(value: number | null | undefined): number | undefined {
  return value != null && value > 0 ? value : undefined;
}

export function salaryRange(job: { salaryMin?: number | null; salaryMax?: number | null }) {
  const min = positiveAmount(job.salaryMin);
  const max = positiveAmount(job.salaryMax);
  return min === undefined && max === undefined ? null : { min, max };
}

/** "da €25k", "fino a €30k" o "€25k – €30k". */
export function salaryLabel({ min, max }: { min?: number; max?: number }) {
  const k = (n: number) => `€${(n / 1000).toFixed(0)}k`;
  if (min !== undefined && max !== undefined) return `${k(min)} – ${k(max)}`;
  return min !== undefined ? `da ${k(min)}` : `fino a ${k(max!)}`;
}
