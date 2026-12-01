import { NextResponse } from 'next/server';
import { dbUnscoped } from '@/utils/db';
import { getPublicJobSlugMapAction } from '@/utils/actions/jobs';
import { PUBLIC_JOB_WHERE, toEmploymentType } from '@/utils/publicJobs';
import { logger } from '@/utils/logger';

export const dynamic = 'force-dynamic';

// Dominio fisso: gli url devono essere gli stessi qualunque sia l'host chiamato.
const SITE_URL = 'https://www.aletheia4job.it';
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const MAX_COMPANY_LENGTH = 200;
const CACHE_CONTROL = 'public, s-maxage=3600, stale-while-revalidate=300';

type Annuncio = {
  titolo: string;
  societa: string;
  url: string;
  data: string;
  scadenza?: string;
  sede?: string;
  contratto?: string;
};

// Giorno di calendario italiano in formato ISO 8601 (AAAA-MM-GG).
const isoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function getAnnunci(societa: string | undefined, limite: number): Promise<Annuncio[]> {
  const jobs = await dbUnscoped.job.findMany({
    // Le pagine pubbliche non controllano la scadenza: il filtro vale solo qui.
    where: {
      ...PUBLIC_JOB_WHERE,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    orderBy: { postedAt: 'desc' },
    // `id` serve solo a ritrovare lo slug: non viene esposto.
    select: { id: true, title: true, company: true, location: true, mode: true, postedAt: true, expiresAt: true },
  });
  if (jobs.length === 0) return [];

  const slugMap = await getPublicJobSlugMapAction();
  // La funzione restituisce [] anche in caso di errore: con annunci presenti è un guasto.
  if (slugMap.length === 0) throw new Error('Mappa degli slug non disponibile');
  const slugById = new Map(slugMap.map(e => [e.id, e.slug]));

  // Confronto in memoria: in SQL (ILIKE) "%" e "_" farebbero da caratteri jolly.
  const wanted = societa?.toLowerCase();

  const annunci: Annuncio[] = [];
  for (const job of jobs) {
    if (annunci.length === limite) break;

    const titolo = job.title.trim();
    const company = job.company.trim();
    const slug = slugById.get(job.id);
    // Senza uno dei campi obbligatori l'annuncio non viene elencato.
    if (!titolo || !company || !slug || !job.postedAt) continue;
    if (wanted && company.toLowerCase() !== wanted) continue;

    const sede = job.location.trim();
    const contratto = toEmploymentType(job.mode);

    annunci.push({
      titolo,
      societa: company,
      url: `${SITE_URL}/offerte-di-lavoro/${slug}`,
      data: isoDay.format(job.postedAt),
      ...(job.expiresAt ? { scadenza: isoDay.format(job.expiresAt) } : {}),
      ...(sede ? { sede } : {}),
      ...(contratto ? { contratto } : {}),
    });
  }
  return annunci;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;

  const societaParam = params.get('societa');
  const societa = societaParam?.trim();
  if (societaParam !== null && (!societa || societa.length > MAX_COMPANY_LENGTH)) {
    return errorResponse(
      `Parametro "societa" non valido: indicare un nome di al massimo ${MAX_COMPANY_LENGTH} caratteri.`,
      400,
    );
  }

  const limiteParam = params.get('limite');
  const limite = limiteParam === null ? DEFAULT_LIMIT : Number(limiteParam);
  if ((limiteParam !== null && !/^\d+$/.test(limiteParam)) || limite < 1 || limite > MAX_LIMIT) {
    return errorResponse(`Parametro "limite" non valido: indicare un numero intero da 1 a ${MAX_LIMIT}.`, 400);
  }

  try {
    const annunci = await getAnnunci(societa, limite);
    return NextResponse.json({ annunci }, { status: 200, headers: { 'Cache-Control': CACHE_CONTROL } });
  } catch (error) {
    logger.error('Errore endpoint pubblico annunci', error);
    return errorResponse('Impossibile recuperare gli annunci al momento.', 500);
  }
}
