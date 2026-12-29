// Indirizzi degli annunci. Modulo server "normale", NON "use server": nessuna di queste
// funzioni deve essere richiamabile dal browser.
import { unstable_cache } from "next/cache";
import { dbUnscoped } from "./db";
import { buildJobSlugMap } from "./jobSlug";
import { logger } from "./logger";
import { jobVisibility } from "./publicJobs";

const getCachedSlugMap = unstable_cache(
  async () => {
    // Tutti gli annunci, anche chiusi: i loro indirizzi devono continuare a rispondere
    // e contano per assegnare i codici.
    const jobs = await dbUnscoped.job.findMany({
      where: {},
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, title: true, status: true, isActive: true, postToCareerPage: true },
    });
    const open = new Set(jobs.filter((job) => jobVisibility(job) === "open").map((job) => job.id));
    return buildJobSlugMap(jobs).map((entry) => ({ ...entry, open: open.has(entry.id) }));
  },
  ["public-job-slug-map-v3"],
  { revalidate: 60, tags: ["public-jobs"] }
);

/** Tutti gli annunci, in qualsiasi stato: solo per trovare un annuncio o per il gestionale. */
export async function getJobSlugMap() {
  try {
    return await getCachedSlugMap();
  } catch (error) {
    logger.error("Errore generazione slug annunci", error);
    return [];
  }
}

/** Per gli elenchi pubblici: solo annunci pubblicati e aperti, solo id e indirizzo. */
export async function getPublicJobSlugMap(): Promise<{ id: string; slug: string }[]> {
  const map = await getJobSlugMap();
  return map.filter((entry) => entry.open).map(({ id, slug }) => ({ id, slug }));
}
