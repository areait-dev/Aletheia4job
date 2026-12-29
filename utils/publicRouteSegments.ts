// Segmenti di primo livello della dashboard autenticata: usati dai
// componenti "flottanti" globali (PublicThemeToggle, CookieConsentBanner)
// montati nel root layout per sapere se nascondersi, dato che quelle route
// hanno già la propria UI equivalente (vedi Navbar.tsx) o non sono nel
// perimetro del sito pubblico.
export const DASHBOARD_ROUTE_SEGMENTS = [
  'dashboard', 'archivio', 'posizioni', 'nuovo-candidato', 'amministrazione', 'presenze',
  'calendario', 'documenti', 'dipendenti', 'inserimento', 'valutazioni', 'selezione', 'statistiche', 'contenuti',
];

export function isDashboardRoute(pathname: string): boolean {
  const firstSegment = (pathname || '/').split('/')[1] || '';
  return DASHBOARD_ROUTE_SEGMENTS.includes(firstSegment);
}

// Pagine mostrate dentro un iframe su altri siti: nessun elemento globale (tema, banner cookie).
export function isEmbedRoute(pathname: string): boolean {
  return (pathname || '/').split('/')[1] === 'incorpora';
}
