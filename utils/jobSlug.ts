import FROZEN_SLUGS from './frozenSlugs.json';

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // rimuove accenti
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'annuncio';
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Estrae un uuid da vecchi formati di slug (id nudo, o "titolo-<uuid>")
// per mantenere compatibili i link gia' condivisi prima dell'introduzione
// degli slug basati sul solo titolo.
export function extractJobIdFromSlug(slug: string): string {
  const match = slug.match(UUID_RE);
  return match ? match[0] : slug;
}

export type JobSlugEntry = { id: string; slug: string; code?: string };

// Indirizzi già pubblicati, legati all'id: restano tali anche se cambia il titolo.
// Prima di una pubblicazione si controllano con scripts/check-frozen-slugs.mjs.
const frozen: Record<string, string> = FROZEN_SLUGS;

const compactId = (id: string) => id.replace(/-/g, '').toLowerCase();

// L'indirizzo di un annuncio non dipende da quali annunci sono aperti o chiusi.
// Quelli nuovi hanno il titolo seguito da un codice preso dall'id: 8 caratteri, di
// più solo se un annuncio precedente ha lo stesso inizio. Per questo `jobs` deve
// arrivare dal più vecchio al più recente: chi c'era già non cambia mai codice.
export function buildJobSlugMap(jobs: { id: string; title: string }[]): JobSlugEntry[] {
  const earlier: string[] = [];
  return jobs.map(({ id, title }) => {
    const compact = compactId(id);
    let length = 8;
    while (length < compact.length && earlier.some((other) => other.startsWith(compact.slice(0, length)))) length++;
    earlier.push(compact);
    if (frozen[id]) return { id, slug: frozen[id] };
    const code = compact.slice(0, length);
    return { id, slug: `${slugify(title)}-${code}`, code };
  });
}

// Indirizzo esatto; poi vecchi link con l'id intero; poi il codice, se il titolo è cambiato.
export function findSlugEntry(map: JobSlugEntry[], slug: string): JobSlugEntry | undefined {
  const exact = map.find((e) => e.slug === slug);
  if (exact) return exact;

  const legacyId = extractJobIdFromSlug(slug);
  const byId = map.find((e) => e.id === legacyId);
  if (byId) return byId;

  const code = slug.match(/-([0-9a-f]{8,32})$/)?.[1];
  return code ? map.find((e) => e.code === code) : undefined;
}
