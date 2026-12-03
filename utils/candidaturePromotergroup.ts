import incorpora from '@/utils/incorpora.json';

const ORIGINE = incorpora.origineCandidatura;

// Un candidato già in archivio che si ricandida dal sito di Promotergroup mantiene la
// fonte originale, ma riceve in `notes` il segno "[sito Promotergroup — data]"
// (stesso schema della Long List Docenti).
export function isCandidaturaPromotergroup(c: { source?: string | null; notes?: string | null }) {
  return c.source === ORIGINE || !!c.notes?.includes(`[${ORIGINE}`);
}

/** Note da salvare su un candidato esistente, oppure `undefined` se non c'è nulla da cambiare. */
export function noteConOrigine(
  candidato: { source?: string | null; notes?: string | null },
  origine: string | undefined,
  data: Date,
): string | undefined {
  if (origine !== ORIGINE || isCandidaturaPromotergroup(candidato)) return undefined;
  const segno = `[${ORIGINE} — ${data.toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}]`;
  return [candidato.notes, segno].filter(Boolean).join('\n\n');
}
