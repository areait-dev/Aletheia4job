// Dominio pubblico ufficiale del sito: unico riferimento per canonical,
// sitemap, robots.txt, dati strutturati degli annunci e feed.
// Volutamente fisso (non dipende dall'host della richiesta né da
// NEXT_PUBLIC_SITE_URL): così www, senza www e *.vercel.app non diventano
// "siti diversi" per Google. Gli altri domini vanno reindirizzati qui da Vercel.
export const SITE_URL = "https://aletheia4job.it";
