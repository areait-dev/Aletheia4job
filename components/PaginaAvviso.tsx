import Link from 'next/link';
import Logo from '@/components/Logo';
import SkipLink from '@/components/SkipLink';

type Props = {
  titolo: string;
  children: React.ReactNode;
  /** Comando del tema nell'intestazione. */
  tema: React.ReactNode;
};

// Pagina pubblica con un solo messaggio e il rimando alle offerte aperte.
export default function PaginaAvviso({ titolo, children, tema }: Props) {
  return (
    <div className="min-h-screen bg-background">
      <SkipLink />
      <header className="border-b border-border/50">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link href="/" aria-label="Aletheia4Job, torna alla home">
            <Logo size={28} showText={false} />
          </Link>
          {tema}
        </div>
      </header>
      <main id="contenuto" tabIndex={-1} className="max-w-lg mx-auto px-4 py-16 text-center space-y-4 focus:outline-none">
        <h1 className="text-2xl sm:text-3xl font-bold">{titolo}</h1>
        <p className="text-muted-foreground leading-relaxed">{children}</p>
        <Link
          href="/"
          className="inline-block px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary-hover transition-colors"
        >
          Vedi le offerte aperte
        </Link>
      </main>
    </div>
  );
}
