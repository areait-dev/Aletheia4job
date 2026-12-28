import type { Prisma } from "@prisma/client";

// Regola unica di visibilità sul sito pubblico: home, sitemap, slug, pagina
// annuncio ed elenco JSON (/api/public/annunci).
export const PUBLIC_JOB_WHERE = {
  isActive: true,
  status: "Aperto",
  postToCareerPage: { not: false },
} satisfies Prisma.JobWhereInput;

// "open": annuncio sul sito. "closed": pubblicato e poi chiuso o in corso (pagina
// "Posizione chiusa", nessuna candidatura). "hidden": 404.
export function jobVisibility(job: { status: string; isActive: boolean; postToCareerPage: boolean | null }) {
  if (!job.isActive || job.postToCareerPage === false) return "hidden" as const;
  if (job.status === PUBLIC_JOB_WHERE.status) return "open" as const;
  return job.status === "Chiuso" || job.status === "In corso" ? ("closed" as const) : ("hidden" as const);
}

// Valore di `employmentType` (JobPosting) a partire da Job.mode.
// "Freelance" non è tra i valori previsti da Google: corrisponde a CONTRACTOR.
export function toEmploymentType(mode: string | null | undefined): string | undefined {
  if (!mode) return undefined;
  const value = mode.toUpperCase().replace("-", "_");
  return value === "FREELANCE" ? "CONTRACTOR" : value;
}
