"use server";

// Unico punto d'ingresso "use server" per il tracking funnel richiamabile da
// un Client Component (click su "Candidati ora"). La visualizzazione annuncio
// e l'invio riuscito candidatura sono invece loggati direttamente lato
// server (Server Component / altre Server Action) tramite
// utils/actions/funnelEvents.ts, che non può stare in un file "use server"
// perché esporta anche un type oltre alla funzione.
import { dbUnscoped } from "../db";
import { PUBLIC_JOB_WHERE } from "../publicJobs";
import { logger } from "../logger";
import { logFunnelEvent } from "./funnelEvents";

// Richiamabile senza login (click di un visitatore): si registra solo per un annuncio aperto,
// e l'organizzazione si legge dall'annuncio, mai dal browser.
export async function logApplyClickAction({ jobId }: { jobId: string; organizationId?: string }): Promise<void> {
  if (typeof jobId !== "string") return;
  try {
    const job = await dbUnscoped.job.findFirst({
      where: { id: jobId, ...PUBLIC_JOB_WHERE },
      select: { organizationId: true },
    });
    if (!job) return;
    await logFunnelEvent({ organizationId: job.organizationId, jobId, eventType: "apply_click" });
  } catch (error) {
    logger.warn("Errore registrazione click (ignorato)", { jobId, error });
  }
}
