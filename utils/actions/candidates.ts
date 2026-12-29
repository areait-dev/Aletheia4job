"use server";

import prisma from "@/utils/db";
import { 
  CandidateType, 
  CreateAndEditCandidateType, 
  GetAllCandidatesActionTypes 
} from "../types";
import { AuditAction, Prisma } from "@prisma/client";
import { canDeleteCandidate, canWrite, createAuditLogEntry, getCurrentUserDisplayName } from "../authz";
import { authenticateAndRedirect } from "./shared";
import { setTenantContext } from "../tenant-context";
import { logger } from "../logger";
import { checkRateLimit, getClientIp } from "../rate-limiter";
import { logFunnelEvent } from "./funnelEvents";
import { validateCvForOrganization } from "../cvStorage";
import { removeCvFileAfterCandidateDelete } from "../cvFileCleanup";
import { SUBMISSION_AUTHOR, isEmail, normalizeEmail, savePublicSubmission, submissionCvUrls, withMinimumDuration } from "../publicSubmission";
import { notifyNewCv } from "../newCvNotification";

// Candidatura spontanea pubblica (nessun annuncio associato). L'organizzazione e
// il proprietario destinatari sono fissati via env, perché la piattaforma è
// multi-tenant e non c'è un job da cui derivarli come per applyToJobAction.
export async function applySpontaneousApplicationAction(values: {
  firstName: string; lastName: string; email: string; phone?: string; city: string;
  sector: string; cvUrl?: string; source?: string;
}) {
  return withMinimumDuration(() => saveSpontaneousApplication(values));
}

async function saveSpontaneousApplication(values: Parameters<typeof applySpontaneousApplicationAction>[0]) {
  const clientIp = getClientIp();
  const rateLimit = checkRateLimit(`spontaneous-application:${clientIp}`, 10, 10 * 60 * 1000);
  if (!rateLimit.allowed) {
    logger.warn("Rate limit superato su applySpontaneousApplicationAction", { clientIp });
    return { ok: false, error: "Troppe richieste. Riprova tra qualche minuto." };
  }

  const organizationId = process.env.PUBLIC_SPONTANEOUS_ORG_ID;
  const userId = process.env.PUBLIC_SPONTANEOUS_USER_ID;

  if (!organizationId || !userId) {
    logger.error("PUBLIC_SPONTANEOUS_ORG_ID / PUBLIC_SPONTANEOUS_USER_ID non configurate.");
    return { ok: false, error: "Servizio momentaneamente non disponibile. Riprova più tardi." };
  }

  setTenantContext({ organizationId, userId, source: "system" });

  try {
    const emailLower = normalizeEmail(values.email);
    if (!isEmail(emailLower)) return { ok: false, error: "Controlla l'indirizzo email." };
    const person = {
      firstName: String(values.firstName ?? "").trim(),
      lastName: String(values.lastName ?? "").trim(),
      phone: values.phone?.trim() || undefined,
      city: String(values.city ?? "").trim(),
      sector: String(values.sector ?? "").trim(),
    };

    // Il CV deve essere un file caricato per questa organizzazione (prefisso organizationId).
    const cvCheck = validateCvForOrganization(values.cvUrl, organizationId);
    if (!cvCheck.ok) return { ok: false, error: cvCheck.error };

    const result = await savePublicSubmission(prisma, {
      organizationId,
      email: emailLower,
      create: {
        ...person,
        role: "Candidatura spontanea",
        seniority: "Mid",
        status: "Nuovo",
        source: values.source || "Candidatura Spontanea",
        userId,
        cvUrl: cvCheck.value,
      },
      submission: { form: "spontanea", data: person, source: values.source, cvUrl: cvCheck.value },
    });

    // Solo dopo che la scrittura è andata a buon fine: logFunnelEvent
    // inghiottisce già i propri errori internamente.
    await logFunnelEvent({ organizationId, eventType: "spontaneous_submitted" });
    await notifyNewCv({
      organizationId,
      candidateId: result.candidateId,
      fullName: `${person.firstName} ${person.lastName}`,
      position: "Candidatura spontanea",
      hasCv: Boolean(cvCheck.value),
      toVerify: !result.isNew,
    });
    return { ok: true };
  } catch (error) {
    logger.error("Errore candidatura spontanea", error);
    return { ok: false, error: "Si è verificato un errore durante l'invio. Riprova." };
  }
}

export async function getAllCandidatesAction(params: GetAllCandidatesActionTypes & { jobId?: string }) {
  const { organizationId } = await authenticateAndRedirect();
  const { search, candidateStatus, province, sector, page = 1, limit = 10, jobId } = params;

  try {
    let whereClause: Prisma.CandidateWhereInput = { organizationId };

    if (jobId) {
      whereClause.applications = { some: { jobId } };
    }

    if (search) {
      whereClause.OR = [
        { firstName: { contains: search, mode: "insensitive" } },
        { lastName: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { city: { contains: search, mode: "insensitive" } },
        { role: { contains: search, mode: "insensitive" } },
        { sector: { contains: search, mode: "insensitive" } },
        { skills: { contains: search, mode: "insensitive" } },
      ];
    }

    if (candidateStatus && candidateStatus !== "tutti") {
      whereClause.status = candidateStatus;
    }

    if (province && province !== "tutte") {
      whereClause.province = { contains: province, mode: "insensitive" };
    }

    if (sector && sector !== "tutti") {
      whereClause.sector = { equals: sector, mode: "insensitive" };
    }

    const skip = (Number(page) - 1) * limit;

    const [candidates, count] = await Promise.all([
      prisma.candidate.findMany({
        where: whereClause,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          applications: {
            select: { 
              jobId: true,
              createdAt: true,
              job: {
                select: { title: true }
              }
            },
            take: 1,
            orderBy: { createdAt: 'desc' }
          }
        }
      }),
      prisma.candidate.count({ where: whereClause }),
    ]);

    return {
      candidates,
      count,
      page: Number(page),
      totalPages: Math.ceil(count / limit)
    };
  } catch (error) {
    logger.error("Errore Database in getAllCandidatesAction", error);
    return { candidates: [], count: 0, page: 1, totalPages: 0 };
  }
}

export async function getSectorsAction() {
  const { organizationId } = await authenticateAndRedirect();
  try {
    const sectors = await prisma.candidate.groupBy({
      where: { organizationId },
      by: ["sector"],
      _count: { sector: true },
      orderBy: { sector: "asc" },
    });
    return sectors.map((s) => ({ sector: s.sector, count: s._count.sector }));
  } catch (error) {
    logger.error("Errore recupero settori candidati", error, { organizationId });
    return [];
  }
}

export async function getSingleCandidateAction(id: string): Promise<CandidateType | null> {
  const { organizationId } = await authenticateAndRedirect();
  try {
    const candidate = await prisma.candidate.findFirst({
      where: { id, organizationId },
      include: {
        applications: {
          include: { job: true },
          orderBy: { createdAt: 'desc' }
        },
        candidateNotes: { where: { authorId: { not: SUBMISSION_AUTHOR } }, orderBy: { createdAt: 'desc' } },
        interviews: { orderBy: { scheduledAt: 'desc' } }
      }
    });
    return candidate as any;
  } catch (error) {
    logger.error("Errore nel recupero del candidato", error, { candidateId: id });
    return null;
  }
}

export async function createCandidateAction(values: CreateAndEditCandidateType): Promise<CandidateType | null> {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return null;
  const cvCheck = validateCvForOrganization(values.cvUrl, organizationId);
  if (!cvCheck.ok) {
    logger.warn("createCandidateAction: cvUrl rifiutato", { organizationId, error: cvCheck.error });
    return null;
  }
  try {
    const candidate = await prisma.$transaction(async (tx) => {
      const created = await tx.candidate.create({
        data: {
          ...values,
          cvUrl: cvCheck.value,
          userId,
          organizationId,
        },
      });
      await createAuditLogEntry({
        userId,
        organizationId,
        action: AuditAction.CREATE,
        entity: "candidate",
        entityId: created.id,
      }, tx);
      return created;
    });
    return candidate;
  } catch (error) {
    logger.error("Errore nella creazione del candidato", error, { organizationId });
    return null;
  }
}

export async function checkEmailExistsAction(email: string): Promise<boolean> {
  const { organizationId } = await authenticateAndRedirect();
  try {
    const existingCandidate = await prisma.candidate.findFirst({
      where: { email, organizationId },
    });
    return !!existingCandidate;
  } catch (error) {
    logger.error("Errore verifica esistenza email candidato", error, { organizationId });
    return false;
  }
}

export async function getCandidateStatsAction() {
  const { organizationId } = await authenticateAndRedirect();
  try {
    const totalCandidates = await prisma.candidate.count({ where: { organizationId } });
    const statusStats = await prisma.candidate.groupBy({
      where: { organizationId },
      by: ["status"],
      _count: { status: true },
    });
    const sectorStats = await prisma.candidate.groupBy({
      where: { organizationId },
      by: ["sector"],
      _count: { sector: true },
      orderBy: { _count: { sector: "desc" } },
      take: 5,
    });
    return {
      totalCandidates,
      statusStats: statusStats.map(s => ({ status: s.status, count: s._count.status })),
      sectorStats: sectorStats.map(s => ({ sector: s.sector, count: s._count.sector })),
    };
  } catch (error) {
    logger.error("Errore recupero statistiche candidati", error, { organizationId });
    return { totalCandidates: 0, statusStats: [], sectorStats: [] };
  }
}

export async function updateCandidateStatusAction(candidateId: string, status: string): Promise<CandidateType | null> {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return null;
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.candidate.updateMany({
        where: { id: candidateId, organizationId },
        data: { status, updatedAt: new Date() },
      });
      if (result.count === 0) return null;
      const current = await tx.candidate.findFirst({ where: { id: candidateId, organizationId } });
      if (!current) return null;
      await createAuditLogEntry({
        userId,
        organizationId,
        action: AuditAction.STATUS_CHANGE,
        entity: "candidate",
        entityId: candidateId,
        metadata: { status },
      }, tx);
      return current;
    });
    return updated;
  } catch (error) {
    logger.error("Errore aggiornamento status candidato", error, { candidateId, status });
    return null;
  }
}

export async function updateCandidateAction(candidateId: string, values: Partial<CreateAndEditCandidateType>): Promise<CandidateType | null> {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return null;

  // Se cambia il CV, il nuovo percorso deve appartenere all'organizzazione dell'utente
  // (o coincidere con quello già salvato per questo candidato).
  let data = values;
  if (values.cvUrl !== undefined) {
    const current = await prisma.candidate.findFirst({ where: { id: candidateId, organizationId }, select: { cvUrl: true } });
    const cvCheck = validateCvForOrganization(values.cvUrl, organizationId, { existingCvUrl: current?.cvUrl });
    if (!cvCheck.ok) {
      logger.warn("updateCandidateAction: cvUrl rifiutato", { candidateId, organizationId, error: cvCheck.error });
      return null;
    }
    data = { ...values, cvUrl: cvCheck.value ?? null } as typeof values;
  }
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.candidate.updateMany({
        where: { id: candidateId, organizationId },
        data,
      });
      if (result.count === 0) return null;
      const current = await tx.candidate.findFirst({ where: { id: candidateId, organizationId } });
      if (!current) return null;
      await createAuditLogEntry({
        userId, organizationId,
        action: AuditAction.UPDATE,
        entity: "candidate",
        entityId: candidateId,
      }, tx);
      return current;
    });
    return updated;
  } catch (error) {
    logger.error("Errore aggiornamento candidato", error, { candidateId });
    return null;
  }
}

export async function getChartsDataAction() {
  const { organizationId } = await authenticateAndRedirect();
  try {
    const [monthlyData, statusData] = await Promise.all([
      prisma.$queryRaw<Array<{ date: string; count: bigint }>>`
        SELECT DATE_TRUNC('month', "createdAt")::date as date, COUNT(*)::int as count
        FROM "Candidate"
        WHERE "organizationId" = ${organizationId}
        GROUP BY DATE_TRUNC('month', "createdAt")
        ORDER BY date ASC
      `,
      prisma.candidate.groupBy({
        where: { organizationId },
        by: ["status"],
        _count: { status: true },
      }),
    ]);
    return {
      monthlyData: monthlyData.map(d => ({
        date: typeof d.date === 'string' ? d.date.split('T')[0] : String(d.date),
        count: Number(d.count),
      })),
      statusData: statusData.map(s => ({
        status: s.status,
        count: s._count.status,
      })),
    };
  } catch (error) {
    logger.error("Errore recupero dati grafici candidati", error, { organizationId });
    return { monthlyData: [], statusData: [] };
  }
}

export async function deleteCandidateAction(candidateId: string): Promise<boolean> {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  // Eliminazione definitiva: solo OWNER e ADMIN (non tutti quelli che possono scrivere).
  if (!canDeleteCandidate(role)) return false;
  const removed: { cvUrls: string[] } = { cvUrls: [] };
  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.candidate.findFirst({
        where: { id: candidateId, organizationId },
        select: { cvUrl: true },
      });
      // Si leggono prima: gli invii si eliminano insieme al candidato.
      const submissions = await tx.candidateNote.findMany({
        where: { candidateId, organizationId, authorId: SUBMISSION_AUTHOR },
        select: { content: true },
      });
      const result = await tx.candidate.deleteMany({
        where: { id: candidateId, organizationId },
      });
      if (result.count > 0) {
        removed.cvUrls = Array.from(new Set([existing?.cvUrl, ...submissionCvUrls(submissions.map((s) => s.content))].filter((u): u is string => !!u)));
        await createAuditLogEntry({ userId, organizationId, action: AuditAction.DELETE, entity: "candidate", entityId: candidateId }, tx);
      }
    });
  } catch (error) {
    logger.error("Errore eliminazione candidato", error, { candidateId });
    return false;
  }

  // Solo dopo il commit: il file del CV si elimina quando il candidato non esiste più nel database.
  // Se l'eliminazione del file fallisce viene registrata e ritentata; per l'utente il candidato resta eliminato.
  for (const cvUrl of removed.cvUrls) {
    await removeCvFileAfterCandidateDelete(cvUrl, { candidateId, organizationId, userId });
  }
  return true;
}

// NOTES
export async function getCandidateNotesAction(candidateId: string) {
  const { organizationId } = await authenticateAndRedirect();
  return prisma.candidateNote.findMany({
    where: { candidateId, organizationId, authorId: { not: SUBMISSION_AUTHOR } },
    orderBy: { createdAt: "desc" },
  });
}

export async function createCandidateNoteAction(values: {
  candidateId: string;
  type: "NOTA" | "VALUTAZIONE" | "COLLOQUIO" | "FEEDBACK";
  content: string;
}) {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return { ok: false, error: "Non autorizzato" };
  try {
    const authorName = await getCurrentUserDisplayName();
    const note = await prisma.$transaction(async (tx) => {
      const created = await tx.candidateNote.create({
        data: {
          organizationId,
          candidateId: values.candidateId,
          authorId: userId,
          authorName,
          type: values.type as any,
          content: values.content.trim(),
        },
      });
      await createAuditLogEntry({ userId, organizationId, action: AuditAction.CREATE, entity: "candidate_note", entityId: created.id }, tx);
      return created;
    });
    return { ok: true, note };
  } catch (error) {
    logger.error("Errore creazione nota candidato", error, { candidateId: values.candidateId });
    return { ok: false, error: "Impossibile salvare la nota" };
  }
}

export async function deleteCandidateNoteAction(noteId: string) {
  const { organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return { ok: false, error: "Non autorizzato" };
  await prisma.candidateNote.deleteMany({ where: { id: noteId, organizationId, authorId: { not: SUBMISSION_AUTHOR } } });
  return { ok: true };
}
