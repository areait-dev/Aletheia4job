import { MetadataRoute } from "next";
import { SITE_URL } from "@/utils/site";
import { isCompanySignUpEnabled } from "@/utils/featureFlags";
import { getPublicJobsAction } from "@/utils/actions";
import { getPublicJobSlugMap } from '@/utils/publicJobSlugs';

// Annunci sempre aggiornati: la sitemap si rigenera a ogni richiesta.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = SITE_URL;
  const [jobs, slugMap] = await Promise.all([
    getPublicJobsAction(),
    getPublicJobSlugMap(),
  ]);
  const slugById = new Map(slugMap.map((e) => [e.id, e.slug]));

  const jobEntries: MetadataRoute.Sitemap = jobs.map((job) => ({
    url: `${siteUrl}/offerte-di-lavoro/${slugById.get(job.id) ?? job.id}`,
    lastModified: job.postedAt ?? undefined,
    changeFrequency: "daily",
    priority: 0.8,
  }));

  return [
    {
      url: siteUrl,
      lastModified: new Date(),
      changeFrequency: "hourly",
      priority: 1,
    },
    {
      url: `${siteUrl}/diventa-docente`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${siteUrl}/registrazione`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    ...(isCompanySignUpEnabled()
      ? [{ url: `${siteUrl}/aziende/registrati`, changeFrequency: "monthly" as const, priority: 0.5 }]
      : []),
    { url: `${siteUrl}/privacy-policy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${siteUrl}/cookie-policy`, changeFrequency: "yearly", priority: 0.2 },
    ...jobEntries,
  ];
}
