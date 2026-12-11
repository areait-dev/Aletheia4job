/**
 * Root Layout Component
 *
 * This is the root layout for the entire Next.js application.
 * It wraps all pages and provides:
 * - Global metadata (SEO, Open Graph, Twitter cards)
 * - Global providers (React Query, Theme, Toast)
 * - Global styles and fonts
 *
 * Key Concepts:
 * - Layouts in Next.js are shared UI that persist across page navigations
 * - Root layout is required and wraps all pages
 * - Metadata is used for SEO and social media sharing
 */
import type { Metadata } from "next";
import "./globals.css";
import Providers from "./providers";
import PublicThemeToggle from "@/components/PublicThemeToggle";
import CookieConsentBanner from "@/components/CookieConsentBanner";
import { SITE_URL } from "@/utils/site";

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: "Offerte di Lavoro | Aletheia4Job",
      template: "%s | Aletheia4Job",
    },
    description:
      "Scopri le offerte di lavoro attive di Aletheia4Job, agenzia per il lavoro. Candidati in pochi click alle posizioni aperte nella tua zona e nel tuo settore.",
    applicationName: "Aletheia4Job",
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    icons: {
      icon: [{ url: "/logo-brand.png", sizes: "any" }],
      apple: [{ url: "/logo-brand.png", type: "image/png" }],
      shortcut: "/logo-brand.png",
    },
    openGraph: {
      type: "website",
      locale: "it_IT",
      siteName: "Aletheia4Job",
      title: "Offerte di Lavoro | Aletheia4Job",
      description:
        "Scopri le offerte di lavoro attive di Aletheia4Job, agenzia per il lavoro. Candidati in pochi click alle posizioni aperte nella tua zona e nel tuo settore.",
      images: [
        {
          url: "/logo-brand-og.png",
          width: 1200,
          height: 630,
          alt: "Aletheia4Job - Offerte di Lavoro",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "Offerte di Lavoro | Aletheia4Job",
      description:
        "Scopri le offerte di lavoro attive di Aletheia4Job, agenzia per il lavoro.",
      images: [
        {
          url: "/logo-brand-og.png",
          width: 1200,
          height: 630,
          alt: "Aletheia4Job - Offerte di Lavoro",
        },
      ],
    },
    // Niente canonical qui: verrebbe ereditato da ogni pagina che non ne
    // dichiara uno, facendola passare per la home. Ogni pagina pubblica ha il suo.
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="it" suppressHydrationWarning>
      <body className="font-sans" suppressHydrationWarning>
        <Providers>
          {children}
          <PublicThemeToggle />
          <CookieConsentBanner />
        </Providers>
      </body>
    </html>
  );
}
