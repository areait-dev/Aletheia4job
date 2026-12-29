import { NextResponse } from 'next/server';
import prisma from '@/utils/db';
import { getAuthContext } from '@/utils/authz';
import { createCvSignedUrl } from '@/utils/cvStorage';
import { SUBMISSION_AUTHOR, parseSubmission } from '@/utils/publicSubmission';

export const dynamic = 'force-dynamic';

/**
 * "Apri CV": genera al momento del clic un link firmato (5 minuti) e reindirizza.
 * Il link non viene mai salvato nel database.
 * Solo utenti loggati dell'organizzazione del candidato; in ogni altro caso 403
 * (anche se il candidato non esiste, per non rivelare quali ID sono validi).
 */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const auth = await getAuthContext().catch(() => null);
  if (!auth) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 });
  }

  const candidate = await prisma.candidate.findFirst({
    where: { id: params.id, organizationId: auth.organizationId },
    select: { cvUrl: true },
  });
  if (!candidate) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 });
  }
  // ?invio=<id>: il CV di un invio dal modulo pubblico, non ancora nella scheda.
  let cvUrl = candidate.cvUrl;
  const invio = new URL(request.url).searchParams.get('invio');
  if (invio) {
    const note = await prisma.candidateNote.findFirst({
      where: { id: invio, candidateId: params.id, organizationId: auth.organizationId, authorId: SUBMISSION_AUTHOR },
      select: { content: true },
    });
    cvUrl = (note && parseSubmission(note.content)?.cvUrl) || null;
  }
  if (!cvUrl) {
    return NextResponse.json({ error: 'Nessun CV caricato' }, { status: 404 });
  }

  const signedUrl = await createCvSignedUrl(cvUrl);
  if (!signedUrl) {
    return NextResponse.json({ error: 'CV non disponibile' }, { status: 404 });
  }

  const response = NextResponse.redirect(signedUrl, 302);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
