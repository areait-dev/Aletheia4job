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

// L'indirizzo di un annuncio dipende solo da lui: mai dagli altri annunci aperti o
// chiusi. Quelli nuovi hanno il titolo seguito da un codice preso dall'id.
export function buildJobSlugMap(jobs: { id: string; title: string }[]): JobSlugEntry[] {
  return jobs.map(({ id, title }) => {
    if (frozen[id]) return { id, slug: frozen[id] };
    const code = id.replace(/-/g, '').slice(0, 8).toLowerCase();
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
