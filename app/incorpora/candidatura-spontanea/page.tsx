import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Lexend } from 'next/font/google';
import CandidaturaIncorporata from '@/components/CandidaturaIncorporata';
import './incorpora.css';

// Pagina pensata solo per l'iframe sul sito di Promotergroup: nessun link interno deve portare qui.
// Intestazioni (CSP frame-ancestors, X-Robots-Tag) in next.config.js, accesso senza login in
// utils/supabase/middleware.ts.

// next/font scarica il font in fase di build e lo serve dal nostro dominio: nessuna richiesta a Google.
const lexend = Lexend({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600'], display: 'swap' });

const NON_INDICIZZARE = { index: false, follow: false };

export const metadata: Metadata = {
  title: 'Candidatura spontanea',
  robots: { ...NON_INDICIZZARE, googleBot: NON_INDICIZZARE },
  alternates: {},
};

export default function CandidaturaIncorporataPage({
  searchParams,
}: {
  searchParams: { tema?: string | string[] };
}) {
  // Apertura diretta nel browser: la pagina non esiste.
  if (headers().get('sec-fetch-dest') === 'document') notFound();

  return (
    <CandidaturaIncorporata
      temaIniziale={searchParams.tema === 'chiaro' ? 'chiaro' : 'scuro'}
      fontClassName={lexend.className}
    />
  );
}
