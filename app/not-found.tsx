import type { Metadata } from 'next';
import PaginaAvviso from '@/components/PaginaAvviso';
import ThemeToggleSeManca from '@/components/ThemeToggleSeManca';

export const metadata: Metadata = { title: 'Pagina non trovata' };

export default function NotFound() {
  return (
    <PaginaAvviso titolo="Pagina non trovata" tema={<ThemeToggleSeManca />}>
      L&apos;indirizzo non esiste o la pagina è stata spostata.
    </PaginaAvviso>
  );
}
