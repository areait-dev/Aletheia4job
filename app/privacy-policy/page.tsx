import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import PrivacyPolicyContent from '@/components/PrivacyPolicyContent';
import SkipLink from '@/components/SkipLink';

export const metadata = {
  title: 'Privacy Policy - Candidati e Lavoratori | Alètheia S.r.l.',
  description: "Informativa Privacy ufficiale per la protezione dei dati dei candidati e gestione dei CV sul portale Alètheia4job.",
  alternates: { canonical: '/privacy-policy' },
};

export default function PrivacyPolicyPage() {
  return (
    <>
    <SkipLink />
    <main id="contenuto" tabIndex={-1} className="min-h-screen bg-background focus:outline-none">
      <div className="relative overflow-hidden bg-gradient-to-br from-primary/15 via-muted/40 to-background border-b border-border/50">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/4 w-96 h-96 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-64 h-64 rounded-full bg-primary/10 blur-2xl" />
        </div>
        <div className="relative max-w-5xl mx-auto px-4 py-10 space-y-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-primary-strong transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Torna alle posizioni
          </Link>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight">Privacy Policy</h1>
          <p className="text-sm text-muted-foreground">Informativa sul trattamento dei dati personali di candidati e lavoratori</p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-10">
        <article className="bg-white/70 dark:bg-background/70 backdrop-blur-md border border-white/40 dark:border-white/10 rounded-3xl p-6 sm:p-10 lg:p-12 shadow-sm space-y-10 text-sm leading-relaxed text-foreground">

          <PrivacyPolicyContent />
        </article>
      </div>
    </main>
    </>
  );
}
