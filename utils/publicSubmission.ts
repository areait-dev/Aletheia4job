// Regola dei moduli pubblici: un candidato già in archivio non si modifica mai.
// Ciò che il visitatore invia resta a parte, in attesa che un operatore decida.
//
// Senza migrazione: l'invio è una CandidateNote riservata (autore SUBMISSION_AUTHOR, contenuto JSON).
// Si elimina insieme al candidato e non compare fra le note dello staff.
import { resolveCvPath } from "./cvStorage";
import { isCandidaturaPromotergroup } from "./candidaturePromotergroup";
import incorpora from "./incorpora.json";

export const SUBMISSION_AUTHOR = "modulo-pubblico";

export type SubmissionForm = "annuncio" | "spontanea" | "docenti";
export type SubmissionStatus = "da_verificare" | "aggiornata" | "ignorata";

export const SUBMISSION_FIELDS = ["firstName", "lastName", "phone", "city", "sector"] as const;
export type SubmissionField = (typeof SUBMISSION_FIELDS)[number];

export type Submission = {
  form: SubmissionForm;
  status: SubmissionStatus;
  data: Partial<Record<SubmissionField, string>>;
  source?: string;
  cvUrl?: string;
  /** Il CV della scheda prima dell'aggiornamento: resta collegato, quindi non viene mai ripulito. */
  previousCvUrl?: string;
  jobTitle?: string;
  appliedLocation?: string;
  /** Testo aggiuntivo del modulo (Long List Docenti): va nelle note solo se l'operatore aggiorna. */
  details?: string;
  resolvedBy?: string;
  resolvedAt?: string;
};

export type NewSubmission = Omit<Submission, "status" | "previousCvUrl" | "resolvedBy" | "resolvedAt">;

export const normalizeEmail = (email: unknown) => (typeof email === "string" ? email.trim().toLowerCase() : "");
export const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export function parseSubmission(content: string): Submission | null {
  try {
    const value = JSON.parse(content);
    return value && typeof value === "object" && value.form && value.status && value.data ? (value as Submission) : null;
  } catch {
    return null;
  }
}

/** Tutti i file citati dagli invii: la pulizia li considera collegati. */
export function submissionCvUrls(contents: string[]): string[] {
  return contents.flatMap((c) => {
    const s = parseSubmission(c);
    return [s?.cvUrl, s?.previousCvUrl].filter((u): u is string => !!u);
  });
}

type ExistingCandidate = Partial<Record<SubmissionField, string | null>> & {
  id: string;
  email: string;
  cvUrl?: string | null;
  notes?: string | null;
  source?: string | null;
};

/** C'è qualcosa che l'operatore dovrebbe vedere? Un doppio clic identico non crea nulla. */
export function hasNewData(candidate: ExistingCandidate, s: NewSubmission): boolean {
  const changed = SUBMISSION_FIELDS.some((f) => !!s.data[f] && s.data[f] !== (candidate[f] ?? "").trim());
  const newCv = !!s.cvUrl && resolveCvPath(s.cvUrl) !== resolveCvPath(candidate.cvUrl);
  const newDetails = !!s.details && !candidate.notes?.includes(s.details);
  const newOrigin = s.source === incorpora.origineCandidatura && !isCandidaturaPromotergroup(candidate);
  return changed || newCv || newDetails || newOrigin;
}

async function findByEmail(db: any, organizationId: string, email: string): Promise<ExistingCandidate | null> {
  // `contains` trova anche indirizzi salvati con maiuscole o spazi; il confronto esatto si fa qui
  // (in SQL "_" e "%" sarebbero caratteri jolly).
  const rows: ExistingCandidate[] = await db.candidate.findMany({
    where: { organizationId, email: { contains: email, mode: "insensitive" } },
    orderBy: { createdAt: "asc" },
  });
  return rows.find((r) => normalizeEmail(r.email) === email) ?? null;
}

/**
 * Salva un invio pubblico. Email nuova: crea il candidato. Email presente: la scheda non si tocca,
 * si collega la candidatura e i dati inviati restano da verificare.
 */
export async function savePublicSubmission(
  db: any,
  params: {
    organizationId: string;
    email: string;
    create: Record<string, unknown>;
    submission: NewSubmission;
    application?: { jobId: string; appliedLocation?: string };
  },
): Promise<{ candidateId: string; isNew: boolean; applicationId: string | null }> {
  const { organizationId, email, create, submission, application } = params;

  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(async (tx: any) => {
        const existing = await findByEmail(tx, organizationId, email);
        const candidateId: string = existing
          ? existing.id
          : (await tx.candidate.create({ data: { ...create, email, organizationId } })).id;

        let applicationId: string | null = null;
        if (application) {
          const already = existing
            ? await tx.application.findUnique({
                where: { candidateId_jobId: { candidateId, jobId: application.jobId } },
                select: { id: true },
              })
            : null;
          if (!already) {
            const created = await tx.application.create({
              data: {
                candidateId,
                jobId: application.jobId,
                organizationId,
                status: "Nuovo",
                // Candidato esistente: nessuna lettura automatica, che riscriverebbe la scheda.
                parsingStatus: existing ? "COMPLETED" : submission.cvUrl ? "PENDING" : undefined,
                appliedLocation: application.appliedLocation,
              },
            });
            applicationId = created.id;
          }
        }

        if (existing && hasNewData(existing, submission)) {
          await tx.candidateNote.create({
            data: {
              organizationId,
              candidateId,
              authorId: SUBMISSION_AUTHOR,
              authorName: "Modulo pubblico",
              type: "NOTA",
              content: JSON.stringify({ ...submission, status: "da_verificare" } satisfies Submission),
            },
          });
        }

        return { candidateId, isNew: !existing, applicationId };
      });
    } catch (error) {
      // Due invii insieme: il vincolo di unicità ferma il secondo, che riparte e trova il primo.
      if ((error as { code?: string })?.code === "P2002" && attempt < 2) continue;
      throw error;
    }
  }
}

// Il tempo di risposta non deve dire se l'email c'era già: ogni invio dura almeno questo.
const MIN_RESPONSE_MS = process.env.NODE_ENV === "test" ? 0 : 3000;

export async function withMinimumDuration<T>(work: () => Promise<T>, minMs = MIN_RESPONSE_MS): Promise<T> {
  const wait = new Promise<void>((resolve) => setTimeout(resolve, minMs));
  try {
    return await work();
  } finally {
    await wait;
  }
}
