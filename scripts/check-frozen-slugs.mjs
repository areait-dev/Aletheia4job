/**
 * Confronta utils/frozenSlugs.json con gli annunci online. SOLA LETTURA: fa solo
 * richieste GET alle pagine pubbliche, non tocca né il database né il file.
 *
 *   node scripts/check-frozen-slugs.mjs              (sito pubblicato)
 *   node scripts/check-frozen-slugs.mjs <indirizzo>  (altro sito)
 *
 * Da eseguire subito prima di pubblicare. Esce con codice 1 se il file va aggiornato.
 */
import { readFileSync } from 'node:fs';

const base = (process.argv[2] ?? 'https://aletheia4job.it').replace(/\/$/, '');
const frozen = JSON.parse(readFileSync(new URL('../utils/frozenSlugs.json', import.meta.url), 'utf8'));
const LIMIT = 50; // massimo accettato da /api/public/jobs

async function get(path) {
  // Il parametro "t" evita risposte conservate dalla cache.
  const res = await fetch(`${base}${path}${path.includes('?') ? '&' : '?'}t=${Date.now()}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res;
}

const slugOf = (url) => url.split('/').pop();
const { jobs } = await (await get(`/api/public/jobs?limit=${LIMIT}`)).json();
const sitemap = await (await get('/sitemap.xml')).text();
const inSitemap = [...sitemap.matchAll(/\/offerte-di-lavoro\/([^<\s]+)<\/loc>/g)].map((m) => m[1]);

const online = new Map(jobs.map((j) => [j.id, { slug: slugOf(j.url), title: j.title }]));
const nuovi = [...online].filter(([id]) => !frozen[id]);
const cambiati = [...online].filter(([id, j]) => frozen[id] && frozen[id] !== j.slug);
const assenti = Object.entries(frozen).filter(([id]) => !online.has(id));
const known = new Set([...online.values()].map((j) => j.slug));
const senzaId = inSitemap.filter((s) => !known.has(s));

console.log(`${base}: ${online.size} annunci nell'elenco, ${inSitemap.length} nella sitemap, ${Object.keys(frozen).length} nel file.`);

if (nuovi.length) {
  console.log(`\nNUOVI (${nuovi.length}): online ma non nel file. Aggiungere queste righe a utils/frozenSlugs.json:`);
  for (const [id, j] of nuovi) console.log(`  "${id}": "${j.slug}",`);
}
if (cambiati.length) {
  console.log(`\nINDIRIZZO DIVERSO (${cambiati.length}): il link online non coincide col file. Di norma va messo nel file quello online:`);
  for (const [id, j] of cambiati) console.log(`  ${j.title}\n    file:   ${frozen[id]}\n    online: ${j.slug}\n    riga:   "${id}": "${j.slug}",`);
}
if (assenti.length) {
  console.log(`\nNON PIÙ ONLINE (${assenti.length}): chiusi, in attesa o eliminati. Le righe possono restare.`);
  for (const [, slug] of assenti) console.log(`  ${slug}`);
}
const troncato = jobs.length >= LIMIT || senzaId.length > 0;
if (troncato) {
  console.log(`\nATTENZIONE: l'elenco non è completo (limite di ${LIMIT} annunci, o annunci scaduti).`);
  for (const s of senzaId) console.log(`  solo in sitemap: ${s}`);
}

const ok = !nuovi.length && !cambiati.length && !troncato;
console.log(ok ? '\nOK: il file è allineato.' : '\nDA CONTROLLARE prima di pubblicare.');
process.exitCode = ok ? 0 : 1;
