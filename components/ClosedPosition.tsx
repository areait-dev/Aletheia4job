import PaginaAvviso from '@/components/PaginaAvviso';
import ThemeToggle from '@/components/ThemeToggle';

// Pagina di un annuncio chiuso o in corso: nessun modulo, solo il rimando alle offerte aperte.
export default function ClosedPosition({ title }: { title: string }) {
  return (
    <PaginaAvviso titolo="Posizione chiusa" tema={<ThemeToggle />}>
      Le candidature per <span className="font-semibold text-foreground">{title}</span> non sono più aperte.
    </PaginaAvviso>
  );
}
