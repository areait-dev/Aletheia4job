import type { Prisma } from "@prisma/client";

// Regola unica di visibilità sul sito pubblico: home, sitemap, slug, pagina
// annuncio ed elenco JSON (/api/public/annunci).
export const PUBLIC_JOB_WHERE = {
  isActive: true,
  status: "Aperto",
  postToCareerPage: { not: false },
} satisfies Prisma.JobWhereInput;

// Valore di `employmentType` (JobPosting) a partire da Job.mode.
// "Freelance" non è tra i valori previsti da Google: corrisponde a CONTRACTOR.
export function toEmploymentType(mode: string | null | undefined): string | undefined {
  if (!mode) return undefined;
  const value = mode.toUpperCase().replace("-", "_");
  return value === "FREELANCE" ? "CONTRACTOR" : value;
}
