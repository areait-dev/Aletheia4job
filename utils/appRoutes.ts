import { DASHBOARD_ROUTE_SEGMENTS } from './publicRouteSegments';

// Primo segmento di ogni percorso che esiste in app/. Il middleware manda al login solo
// questi: un indirizzo inesistente deve arrivare a Next, che risponde 404.
// tests/not-found.test.ts controlla che l'elenco coincida con le cartelle di app/.
export const APP_ROUTE_SEGMENTS = [
  ...DASHBOARD_ROUTE_SEGMENTS,
  'contenuti',
  'api', 'auth', 'aziende', 'cookie-policy', 'diventa-docente', 'incorpora', 'invito', 'login',
  'offerte-di-lavoro', 'privacy-policy', 'registrazione', 'reimposta-password', 'sign-in', 'sign-up',
];

export function isAppRoute(pathname: string): boolean {
  let segment = pathname.split('/')[1] ?? '';
  try {
    segment = decodeURIComponent(segment);
  } catch {
    return true; // indirizzo malformato: resta protetto
  }
  return segment === '' || APP_ROUTE_SEGMENTS.includes(segment);
}
