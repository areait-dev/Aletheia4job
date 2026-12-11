import { MetadataRoute } from "next";
import { SITE_URL } from "@/utils/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/offerte-di-lavoro"],
        disallow: [
          "/dashboard",
          "/selezione",
          "/statistiche",
          "/posizioni",
          "/nuovo-candidato",
          "/calendario",
          "/amministrazione",
          "/dipendenti",
          "/presenze",
          "/documenti",
          "/inserimento",
          "/valutazioni",
          "/login",
          "/sign-in",
          "/sign-up",
          "/invito",
          "/reimposta-password",
          "/auth",
          "/incorpora",
          "/api",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
