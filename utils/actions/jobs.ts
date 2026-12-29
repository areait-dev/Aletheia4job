"use server";

import prisma, { dbUnscoped } from "@/utils/db";
import { setTenantContext, runWithTenantContext } from "@/utils/tenant-context";
import {
  JobType, 
  CreateAndEditJobType,
  JobStatus,
  JobMode,
  createAndEditJobSchema,
  updateJobSchema
} from "../types";
import { AuditAction, Prisma } from "@prisma/client";
import { canWrite, createAuditLogEntry } from "../authz";
import { authenticateAndRedirect } from "./shared";
import { inngest } from "@/inngest/client";
import { buildJobSlugMap, findSlugEntry } from "@/utils/jobSlug";
import { logger } from "../logger";
import { checkRateLimit, getClientIp } from "../rate-limiter";
import { unstable_cache } from "next/cache";
import { logFunnelEvent } from "./funnelEvents";
import { validateCvForOrganization } from "../cvStorage";
import { PUBLIC_JOB_WHERE, jobVisibility } from "../publicJobs";
import { deleteJobIfNoApplications } from "../jobDeletion";

// Libreria OpenAI (compatibile con Groq)
import OpenAI from 'openai';
import { sendEmail } from "@/utils/email";
import { notifyNewCv } from "@/utils/newCvNotification";

// Crea cartella per la posizione aperta in Supabase Storage
async function ensureJobFolder(jobId: string) {
  try {
    const { createServiceClient } = await import('@/utils/supabase/service');
    const supabase = createServiceClient();
    const { error } = await supabase.storage
      .from('cvs')
      .upload(`${jobId}/.keep`, new Uint8Array(0), { upsert: true, contentType: 'text/plain' });
    if (error && !error.message.includes('Duplicate')) {
      logger.warn('[ensureJobFolder] Errore creazione cartella', { message: error.message });
    }
  } catch (e) {
    logger.warn('[ensureJobFolder] Fallito', { error: e });
  }
}

// Configurazione client per Groq
function getGroqClient() {
  return new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: "https://api.groq.com/openai/v1",
  });
}

export async function createJobAction(values: CreateAndEditJobType): Promise<JobType | null> {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return null;
  // Una Server Action riceve qualsiasi cosa: si salvano solo i campi dello schema, validati.
  const parsed = createAndEditJobSchema.safeParse(values);
  if (!parsed.success) {
    logger.warn("Creazione job rifiutata: dati non validi", { organizationId, fields: parsed.error.issues.map((i) => i.path.join(".")) });
    return null;
  }
  try {
    const job = await prisma.$transaction(async (tx) => {
      const created = await tx.job.create({
        data: {
          ...(parsed.data as CreateAndEditJobType),
          ...(parsed.data.locationInputType === "single" ? { locationOptions: [] } : {}),
          userId,
          organizationId,
        },
      });
      await createAuditLogEntry({ userId, organizationId, action: AuditAction.CREATE, entity: "job", entityId: created.id }, tx);
      return created;
    });
    ensureJobFolder(job.id);
    return {
      ...job,
      status: job.status as JobStatus,
      mode: job.mode as JobMode,
    };
  } catch (error) {
    logger.error("Errore creazione job", error, { organizationId });
    return null;
  }
}

export async function getAllJobsAction() {
  const { organizationId } = await authenticateAndRedirect();
  try {
    return await prisma.job.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { applications: true } } }
    });
  } catch (error) {
    logger.error("Errore fetch jobs", error, { organizationId });
    return [];
  }
}

export async function getSingleJobAction(id: string) {
  const { organizationId } = await authenticateAndRedirect();
  try {
    return await prisma.job.findFirst({
      where: { id, organizationId },
      include: {
        applications: {
          include: { candidate: true },
          orderBy: { createdAt: 'desc' }
        }
      }
    });
  } catch (error) {
    logger.error("Errore fetch singolo job", error, { jobId: id });
    return null;
  }
}

export async function updateJobAction(jobId: string, values: Partial<CreateAndEditJobType>): Promise<JobType | null> {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return null;
  const parsed = updateJobSchema.safeParse(values);
  if (!parsed.success) {
    logger.warn("Modifica job rifiutata: dati non validi", { jobId, fields: parsed.error.issues.map((i) => i.path.join(".")) });
    return null;
  }
  const data = { ...parsed.data };
  if (data.locationInputType === "single") data.locationOptions = [];
  // Chiusura senza città (ammessa solo se non aperto): le sedi salvate restano com'erano.
  if (data.locationInputType === "select" && !data.locationOptions?.length) {
    delete data.locationInputType;
    delete data.locationOptions;
  }
  try {
    const updatedJob = await prisma.$transaction(async (tx) => {
      const result = await tx.job.updateMany({
        where: { id: jobId, organizationId },
        data,
      });
      if (result.count === 0) return null;
      await createAuditLogEntry({ userId, organizationId, action: AuditAction.UPDATE, entity: "job", entityId: jobId }, tx);
      return tx.job.findFirst({ where: { id: jobId, organizationId } });
    });
    if (!updatedJob) return null;
    if (updatedJob.status === "Aperto") ensureJobFolder(jobId);
    return {
      ...updatedJob,
      status: updatedJob.status as JobStatus,
      mode: updatedJob.mode as JobMode,
    };
  } catch (error) {
    logger.error("Errore update job", error, { jobId });
    return null;
  }
}

export type DeleteJobResult =
  | { success: true }
  | { success: false; reason: "forbidden" | "error" }
  | { success: false; reason: "has_applications"; applications: number };

export async function deleteJobAction(id: string): Promise<DeleteJobResult> {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) {
    logger.warn("Eliminazione job negata: ruolo senza permessi di scrittura", { jobId: id, role });
    return { success: false, reason: "forbidden" };
  }
  try {
    const outcome = await runWithTenantContext({ organizationId, userId, role, source: "session" }, () =>
      prisma.$transaction(async (tx) => {
        const result = await deleteJobIfNoApplications(tx, { id, organizationId });
        if (result.status === "deleted") {
          await createAuditLogEntry({ userId, organizationId, action: AuditAction.DELETE, entity: "job", entityId: id }, tx);
        }
        return result;
      })
    );
    if (outcome.status === "has_applications") {
      return { success: false, reason: "has_applications", applications: outcome.applications };
    }
    return outcome.status === "deleted" ? { success: true } : { success: false, reason: "error" };
  } catch (error) {
    logger.error("Errore delete job", error, { jobId: id });
    return { success: false, reason: "error" };
  }
}

// Career page pubblica: nessun dato per-utente (stesso risultato per tutti i
// visitatori a parità di filtri), quindi la query può essere messa in cache
// invece di rieseguirla ad ogni richiesta. `unstable_cache` chiave la cache
// anche sugli argomenti della funzione, quindi ogni combinazione di filtri
// (sector/location/mode) ottiene la propria entry, coerente con quanto
// mostrato all'utente; uno annuncio nuovo può impiegare fino a 60s a comparire.
const getCachedPublicJobs = unstable_cache(
  async (sector?: string, location?: string, mode?: string) => {
    const where: Prisma.JobWhereInput = { ...PUBLIC_JOB_WHERE };
    if (sector && sector !== "tutti") where.sector = { equals: sector, mode: "insensitive" };
    if (location) where.location = { contains: location, mode: "insensitive" };
    if (mode) where.mode = mode;

    return dbUnscoped.job.findMany({
      where,
      orderBy: { postedAt: "desc" },
      select: {
        id: true, title: true, company: true, companyLogoUrl: true, imageUrl: true, location: true, sector: true, mode: true,
        salaryMin: true, salaryMax: true, salaryCurrency: true, remoteType: true,
        experienceLevel: true, postedAt: true, description: true, requirements: true, benefits: true,
        locationInputType: true, locationOptions: true,
      },
    });
  },
  ["public-jobs"],
  { revalidate: 60, tags: ["public-jobs"] }
);

export async function getPublicJobsAction(params?: { sector?: string; location?: string; mode?: string; }) {
  try {
    return await getCachedPublicJobs(params?.sector, params?.location, params?.mode);
  } catch (error) {
    logger.error("Errore fetch public jobs", error);
    return [];
  }
}

// Career page pubblica: aggrega job di TUTTE le organizzazioni per design (nessuna
// sessione utente disponibile), quindi usa deliberatamente il client non scoped.
// Stessa motivazione di cache di getPublicJobsAction sopra.
const getCachedPublicJobSlugMap = unstable_cache(
  async () => {
    // Tutti gli annunci, anche chiusi: i loro indirizzi devono continuare a rispondere.
    const jobs = await dbUnscoped.job.findMany({
      where: {},
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, title: true },
    });
    return buildJobSlugMap(jobs);
  },
  ["public-job-slug-map-v2"],
  { revalidate: 60, tags: ["public-jobs"] }
);

export async function getPublicJobSlugMapAction() {
  try {
    return await getCachedPublicJobSlugMap();
  } catch (error) {
    logger.error("Errore generazione slug annunci", error);
    return [];
  }
}

// Dall'indirizzo all'annuncio. Un indirizzo non più attuale (titolo cambiato, vecchi
// link con l'id) porta all'annuncio giusto, con `canonicalSlug` diverso da quello chiesto.
// null per indirizzi sconosciuti e per annunci mai pubblicati o in attesa.
export async function resolvePublicJobSlugAction(
  slug: string,
): Promise<{ id: string; canonicalSlug: string; title: string; closed: boolean } | null> {
  const entry = findSlugEntry(await getPublicJobSlugMapAction(), slug);
  if (!entry) return null;

  // Lo stato si legge sempre aggiornato, fuori dalla cache degli indirizzi.
  const job = await dbUnscoped.job.findFirst({
    where: { id: entry.id },
    select: { title: true, status: true, isActive: true, postToCareerPage: true },
  });
  const visibility = job ? jobVisibility(job) : "hidden";
  if (!job || visibility === "hidden") return null;

  return { id: entry.id, canonicalSlug: entry.slug, title: job.title, closed: visibility === "closed" };
}

export async function getPublicJobByIdAction(id: string) {
  try {
    return await dbUnscoped.job.findFirst({
      where: { id, ...PUBLIC_JOB_WHERE },
      select: {
        id: true, organizationId: true, title: true, company: true, companyLogoUrl: true, imageUrl: true, location: true, sector: true, mode: true,
        salaryMin: true, salaryMax: true, salaryCurrency: true, remoteType: true,
        experienceLevel: true, postedAt: true, expiresAt: true, description: true, requirements: true, responsibilities: true, benefits: true,
        locationInputType: true, locationOptions: true,
      },
    });
  } catch (error) {
    logger.error("Errore fetch public job by id", error, { jobId: id });
    return null;
  }
}

export async function applyToJobAction(values: {
  jobId: string; firstName: string; lastName: string; email: string; phone?: string; city: string; cvUrl?: string; source?: string; appliedLocation?: string;
}) {
  const clientIp = getClientIp();
  const rateLimit = checkRateLimit(`apply-to-job:${clientIp}`, 10, 10 * 60 * 1000);
  if (!rateLimit.allowed) {
    logger.warn("Rate limit superato su applyToJobAction", { clientIp, jobId: values.jobId });
    return { ok: false, error: "Troppe richieste. Riprova tra qualche minuto." };
  }

  try {
    // Nessuna sessione utente qui (form pubblico di candidatura): l'organizzazione
    // viene derivata dal Job target con una lettura non scoped, poi il tenant
    // context viene popolato esplicitamente per la transazione che segue.
    // Stessa regola di visibilità del sito: un annuncio chiuso o non pubblicato non
    // accetta candidature. Il controllo sul tipo evita che un id mancante faccia
    // saltare il filtro di Prisma e scelga un annuncio qualsiasi.
    const job = typeof values.jobId === "string"
      ? await dbUnscoped.job.findFirst({
          where: { id: values.jobId, ...PUBLIC_JOB_WHERE },
          select: { organizationId: true, sector: true, title: true, userId: true, category: true, locationInputType: true, locationOptions: true }
        })
      : null;

    if (!job) {
      return { ok: false, error: "Posizione non trovata o non più aperta" };
    }

    // La sede si controlla anche qui: per gli annunci con elenco vale solo una delle
    // città previste, per quelli a sede unica non si salva nulla.
    const sede = typeof values.appliedLocation === "string" ? values.appliedLocation.trim() : "";
    const sedi = job.locationInputType === "select" ? (job.locationOptions ?? []).map((c) => c.trim()) : [];
    const sedeRichiesta = sedi.length > 0;
    if (sedeRichiesta && !sedi.includes(sede)) {
      return { ok: false, error: "Scegli la sede per cui ti candidi." };
    }

    const { organizationId, userId: jobCreatorId } = job;
    const emailLower = values.email.toLowerCase();

    setTenantContext({ organizationId, source: "system" });

    // Il CV deve essere un file caricato per l'organizzazione dell'annuncio.
    const existingForCv = values.cvUrl
      ? await prisma.candidate.findFirst({
          where: { email: { equals: emailLower, mode: 'insensitive' }, organizationId },
          select: { cvUrl: true },
        })
      : null;
    const cvCheck = validateCvForOrganization(values.cvUrl, organizationId, { existingCvUrl: existingForCv?.cvUrl });
    if (!cvCheck.ok) return { ok: false, error: cvCheck.error };
    const cvValue = cvCheck.value;

    // Operazioni DB atomiche in transazione
    const result = await prisma.$transaction(async (tx) => {
      // Find or create candidate
      let candidate = await tx.candidate.findFirst({
        where: { email: { equals: emailLower, mode: 'insensitive' }, organizationId }
      });

      if (candidate) {
        candidate = await tx.candidate.update({
          where: { id: candidate.id },
          data: {
            firstName: values.firstName,
            lastName: values.lastName,
            phone: values.phone || candidate.phone,
            city: values.city,
            role: job.title,
            ...(cvValue ? { cvUrl: cvValue } : {}),
          },
        });
      } else {
        candidate = await tx.candidate.create({
          data: {
            firstName: values.firstName,
            lastName: values.lastName,
            email: emailLower,
            phone: values.phone,
            city: values.city,
            role: job.title,
            seniority: 'Mid',
            sector: job.category || job.sector,
            status: "Nuovo",
            source: values.source || "Career Page",
            organizationId,
            userId: jobCreatorId,
            cvUrl: cvValue,
          },
        });
      }

      // Check duplicate application
      const existingApp = await tx.application.findUnique({
        where: { candidateId_jobId: { candidateId: candidate.id, jobId: values.jobId } }
      });

      if (existingApp) {
        throw new Error("DUPLICATE_APPLICATION");
      }

      // Create application record
      const application = await tx.application.create({
        data: {
          candidateId: candidate.id,
          jobId: values.jobId,
          organizationId,
          status: "Nuovo",
          parsingStatus: cvValue ? "PENDING" : undefined,
          appliedLocation: sedeRichiesta ? sede : undefined,
        }
      });

      return { candidateId: candidate.id, applicationId: application.id };
    });

    // CV parsing asincrono via Inngest
    if (cvValue) {
      try {
        await inngest.send({
          name: "cv/process.requested",
          data: {
            applicationId: result.applicationId,
            candidateId: result.candidateId,
            jobId: values.jobId,
            organizationId: job.organizationId,
            cvUrl: cvValue,
          },
        });
      } catch (e) {
        logger.error("[applyToJobAction] Errore invio a Inngest", e);
      }
    }

    // Solo dopo che la scrittura di candidato/candidatura è andata a buon
    // fine: logFunnelEvent inghiottisce già i propri errori internamente.
    await logFunnelEvent({ organizationId: job.organizationId, jobId: values.jobId, eventType: "application_submitted" });

    // Conferma al candidato. Il testo non riprende i campi del form pubblico, così
    // non si può usare per spedire contenuti a terzi. Se l'invio fallisce la
    // candidatura resta valida (sendEmail non lancia eccezioni).
    const title = job.title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    await sendEmail({
      to: emailLower,
      subject: `Candidatura ricevuta: ${job.title}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937">
        <p>Abbiamo ricevuto la tua candidatura per la posizione <strong>${title}</strong>.</p>
        <p>Ti ricontatteremo se il tuo profilo è in linea con la ricerca.</p>
        <p>Alètheia</p>
      </div>`,
    });

    await notifyNewCv({
      organizationId,
      candidateId: result.candidateId,
      fullName: `${values.firstName} ${values.lastName}`,
      position: job.title,
      hasCv: Boolean(cvValue),
    });

    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === "DUPLICATE_APPLICATION") {
      return { ok: false, error: "Hai già inviato una candidatura per questa posizione." };
    }
    logger.error("[applyToJobAction] Errore critico durante l'invio", error);
    const errorMessage = error instanceof Error ? error.message : "Errore interno del server";
    return { ok: false, error: `Impossibile completare l'invio: ${errorMessage}` };
  }
}

export async function updateApplicationStatusAction(applicationId: string, status: string) {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canWrite(role)) return null;
  try {
    const application = await prisma.$transaction(async (tx) => {
      const updated = await tx.application.update({
        where: { id: applicationId, organizationId },
        data: { status },
        include: { candidate: { select: { firstName: true, lastName: true } } }
      });
      await createAuditLogEntry({
        userId, organizationId, action: AuditAction.UPDATE, entity: "application", entityId: applicationId,
        metadata: { status, candidate: `${updated.candidate.firstName} ${updated.candidate.lastName}` }
      }, tx);
      return updated;
    });
    return application;
  } catch (error) {
    logger.error("Errore update application", error, { applicationId });
    return null;
  }
}

export async function getActiveJobsForFeed() {
  return dbUnscoped.job.findMany({ where: { isActive: true }, orderBy: { postedAt: 'desc' } });
}

export async function getJobStatsBySourceAction() {
  const { organizationId } = await authenticateAndRedirect();
  try {
    const sourceStats = await prisma.job.groupBy({ where: { organizationId }, by: ['utmSource'], _count: { utmSource: true }, orderBy: { _count: { utmSource: 'desc' } } });
    return sourceStats.map((item) => ({ source: item.utmSource || 'direct', count: item._count.utmSource }));
  } catch (error) { 
    logger.error("Errore stats job", error, { organizationId });
    return []; 
  }
}

/**
 * NUOVA FUNZIONE: Genera Job Description con GROQ (Llama 3 70B)
 */
export async function generateJobDescriptionAction({
  title,
  company,
  location,
  experienceLevel,
  remoteType,
}: {
  title: string;
  company: string;
  location: string;
  experienceLevel: string;
  remoteType: string;
}) {
  if (!process.env.GROQ_API_KEY) {
    throw new Error("Chiave API GROQ non configurata");
  }

  try {
    const prompt = `
      Agisci come un esperto Recruiter Senior e Analista del Mercato del Lavoro italiano.
      Genera una job description completa per il ruolo di "${title}" presso "${company}" a "${location}".
      Livello esperienza: ${experienceLevel}
      Modalità: ${remoteType}

       ANALISI AUTONOMA RICHIESTA:
      1. SALARY RANGE: Stima un range realistico (min/max in € RAL annuali) basandoti sulle medie di mercato italiane attuali per questa mansione e zona geografica.
      2. CATEGORY: Classifica il ruolo in una macro-categoria professionale standard (es. "IT & Sviluppo", "Vendite & Commerciale", "Amministrazione & HR", "Produzione & Logistica", "Marketing", "Sanità", ecc.)
      3. INDUSTRY: Identifica il settore industriale/mercato di riferimento basandoti sul titolo del ruolo e sul contesto aziendale.
      4. LOCATION: Estrai automaticamente Città, Provincia e inferisci il CAP principale dalla location fornita.

       ⚠️ FORMATO OUTPUT:
      Restituisci SOLO un oggetto JSON valido. I campi salaryMin e salaryMax DEVONO essere numeri (integer). 
      Tutto il testo deve essere in italiano professionale.
      5. SECTOR: Inferisci il settore produttivo/merceologico (es. "Information Technology", "Vendite", "Sanità", "Marketing", "Logistica", "Amministrazione", "Ristorazione", ecc.) in base al titolo del ruolo.

      {
        "description": "string",
        "requirements": "string (elenco puntato con '\\n')",
        "responsibilities": "string (elenco puntato con '\\n')",
        "benefits": "string (elenco puntato con '\\n')",
        "salaryMin": 25000,
        "salaryMax": 32000,
        "salaryText": "25.000 - 32.000 € RAL",
        "category": "Categoria professionale inferita",
        "industry": "Industria/mercato inferito",
        "sector": "Settore produttivo inferito dal titolo",
        "city": "Città estratta",
        "province": "Provincia estratta",
        "postalCode": "CAP principale",
        "country": "IT",
        "locationFormatted": "Città (Provincia), Italia"
      }
    `;

    const groqClient = getGroqClient();
    const response = await groqClient.chat.completions.create({
      model: "openai/gpt-oss-120b",
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0.6, // Leggermente più basso per dati strutturati più precisi
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error("Nessuna risposta da Groq");

    return JSON.parse(content);

  } catch (error) {
    logger.error("Errore generazione AI (Groq)", error);
    throw new Error("Impossibile generare la Job Description. Riprova più tardi.");
  }
}