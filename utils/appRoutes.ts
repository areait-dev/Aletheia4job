// Il middleware lascia arrivare a Next senza login, per il 404, solo gli indirizzi che di certo
// non esistono. In ogni caso dubbio (elenco mancante, cartella dinamica al primo livello,
// indirizzo malformato) l'indirizzo è considerato esistente, quindi protetto.
export function isAppRoute(pathname: string): boolean {
  let sections: string[];
  let segment: string;
  try {
    sections = JSON.parse(process.env.APP_SECTIONS ?? '');
    // anche "%2F", "%5C" e "%00" contano da separatori: nel dubbio vale la sezione che precede
    segment = decodeURIComponent(pathname.split('/')[1] ?? '').split(/[/\\\u0000]/)[0];
  } catch {
    return true;
  }
  if (sections.length === 0 || sections.some((s) => s.startsWith('['))) return true;
  return segment === '' || sections.includes(segment);
}

// Indirizzo esatto o sottopagina: "/login" non comprende "/login-interno".
export function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

// Tutto ciò che si vede senza login. Quello che non è qui, se esiste, è protetto.
export const PUBLIC_SECTIONS = [
  '/login', '/invito', '/auth/callback',
  '/offerte-di-lavoro', '/registrazione', '/diventa-docente', '/privacy-policy', '/cookie-policy',
  '/aziende/registrati', '/aziende/termini', '/aziende/privacy-azienda',
  '/api/upload-cv', '/api/public',
];
// Solo l'indirizzo esatto. /reimposta-password/nuova richiede la sessione di recupero.
export const PUBLIC_PAGES = ['/', '/reimposta-password', '/robots.txt', '/sitemap.xml'];
