"use server";

// Dati inviati dai moduli pubblici per un candidato già in archivio: li decide un operatore.
import prisma from "@/utils/db";
import { AuditAction } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { canWrite, createAuditLogEntry } from "../authz";
import { authenticateAndRedirect } from "./shared";
import { logger } from "../logger";
import { isCandidaturaPromotergroup, noteConOrigine } from "../candidaturePromotergroup";
import {
  SUBMISSION_AUTHOR,
  SUBMISSION_FIELDS,
  parseSubmission,
  type Submission,
  type SubmissionField,
} from "../publicSubmission";

export type PendingSubmission = Submission & { id: string; createdAt: Date };

export async function getPendingSubmissionsAction(candidateId: string): Promise<PendingSubmission[]> {
  const { organizationId } = await authenticateAndRedirect();
  const notes = await prisma.candidateNote.findMany({
    where: { candidateId, organizationId, authorId: SUBMISSION_AUTHOR },
    orderBy: { createdAt: "desc" },
  });
  return notes.flatMap((n) => {
    const s = parseSubmission(n.content);
    return s?.status === "da_verificare" ? [{ ...s, id: n.id, createdAt: n.createdAt }] : [];
  });
}

/** Per il cruscotto: i candidati con invii ancora da verificare. */
export async function getCandidatesToVerifyAction(): Promise<{ id: string; name: string; count: number }[]> {
  const { organizationId } = await authenticateAndRedirect();
  const notes = await prisma.candidateNote.findMany({
    where: { organizationId, authorId: SUBMISSION_AUTHOR, content: { contains: '"status":"da_verificare"' } },
    orderBy: { createdAt: "desc" },
    select: { candidateId: true, candidate: { select: { firstName: true, lastName: true } } },
  });
  const byId = new Map<string, { id: string; name: string; count: number }>();
  for (const n of notes) {
    const row = byId.get(n.candidateId) ?? { id: n.candidateId, name: `${n.candidate.firstName} ${n.candidate.lastName}`, count: 0 };
    row.count++;
    byId.set(n.candidateId, row);
  }
  return Array.from(byId.values());
}

/**
 * "aggiorna": copia nella scheda solo i campi scelti (più "cv" per il nuovo CV).
 * "ignora": la scheda resta com'è. In entrambi i casi l'invio e i suoi file restano conservati.
 */
export async function resolveSubmissionAction(
  submissionId: string,
  decision: "aggiorna" | "ignora",
  fields: string[] = [],
): Promise<{ ok: boolean; error?: string }> {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return { ok: false, error: "Non autorizzato" };
  if (decision !== "aggiorna" && decision !== "ignora") return { ok: false, error: "Scelta non valida" };

  try {
    const note = await prisma.candidateNote.findFirst({
      where: { id: submissionId, organizationId, authorId: SUBMISSION_AUTHOR },
    });
    const submission = note && parseSubmission(note.content);
    if (!note || !submission || submission.status !== "da_verificare") {
      return { ok: false, error: "Invio non trovato o già gestito" };
    }

    await prisma.$transaction(async (tx) => {
      const candidate = await tx.candidate.findFirst({ where: { id: note.candidateId, organizationId } });
      if (!candidate) throw new Error("Candidato non trovato");

      const data: Record<string, string | null> = {};
      let previousCvUrl: string | undefined;
      if (decision === "aggiorna") {
        for (const f of SUBMISSION_FIELDS) {
          const value = submission.data[f as SubmissionField];
          if (fields.includes(f) && value) data[f] = value;
        }
        if (fields.includes("cv") && submission.cvUrl) {
          data.cvUrl = submission.cvUrl;
          data.resumeText = null; // era il testo del CV precedente
          previousCvUrl = candidate.cvUrl ?? undefined; // il file resta collegato all'invio
        }
        let notes = candidate.notes;
        if (submission.details && !notes?.includes(submission.details)) {
          notes = [notes, submission.details].filter(Boolean).join("\n\n");
        }
        if (!isCandidaturaPromotergroup(candidate)) {
          notes = noteConOrigine({ source: candidate.source, notes }, submission.source, note.createdAt) ?? notes;
        }
        if (notes !== candidate.notes) data.notes = notes;
      }

      // Condizionato al contenuto letto: se un altro operatore ha già deciso, non si fa nulla.
      const claimed = await tx.candidateNote.updateMany({
        where: { id: note.id, organizationId, content: note.content },
        data: {
          content: JSON.stringify({
            ...submission,
            status: decision === "aggiorna" ? "aggiornata" : "ignorata",
            previousCvUrl,
            resolvedBy: userId,
            resolvedAt: new Date().toISOString(),
          } satisfies Submission),
        },
      });
      if (claimed.count === 0) throw new Error("Invio già gestito");

      if (Object.keys(data).length > 0) {
        await tx.candidate.updateMany({ where: { id: candidate.id, organizationId }, data });
        await createAuditLogEntry(
          { userId, organizationId, action: AuditAction.UPDATE, entity: "candidate", entityId: candidate.id },
          tx,
        );
      }
    });

    revalidatePath(`/archivio/${note.candidateId}`);
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (error) {
    logger.error("Errore gestione dati inviati", error, { submissionId });
    return { ok: false, error: "Impossibile completare l'operazione. Ricarica la pagina." };
  }
}
