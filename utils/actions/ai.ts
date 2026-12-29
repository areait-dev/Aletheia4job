"use server";

import prisma from "@/utils/db";
import { authenticateAndRedirect } from "./shared";
import { canWrite } from "../authz";
import { inngest } from "@/inngest/client";
import { revalidatePath } from "next/cache";
import { parseCvWithAI } from "@/lib/aiCv";
import { processAICandidateAnalysis } from "../aiAnalysis";

export async function parseCVAction(text: string) {
  // Fuori dal try: il rimando al login non va intercettato. L'AI si chiama solo dopo i controlli.
  const { role } = await authenticateAndRedirect();
  if (!canWrite(role)) return null;
  try {
    return await parseCvWithAI(text);
  } catch (error) {
    console.error("Errore AI CV Parsing:", error);
    return null;
  }
}

export async function calculateMatchingScoreAction(candidateId: string, jobId: string) {
  try {
    const { role } = await authenticateAndRedirect();
    if (!canWrite(role)) return { ok: false, error: "Non autorizzato" };

    return await processAICandidateAnalysis(candidateId, jobId);
  } catch (error) {
    console.error('Error in AI matching action:', error);
    return { ok: false, error: "Errore durante l'analisi AI" };
  }
}

export async function retryCvParsingAction(applicationId: string) {
  try {
    const { role } = await authenticateAndRedirect();
    if (!canWrite(role)) return { ok: false, error: "Non autorizzato" };

    const application = await prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        candidate: { select: { id: true, cvUrl: true } },
        job: { select: { id: true, organizationId: true } },
      },
    });

    if (!application) return { ok: false, error: "Candidatura non trovata" };

    await prisma.application.update({
      where: { id: applicationId },
      data: { parsingStatus: "PENDING", parsingError: null },
    });

    await inngest.send({
      name: "cv/process.requested",
      data: {
        applicationId,
        candidateId: application.candidateId,
        jobId: application.job.id,
        organizationId: application.job.organizationId,
        cvUrl: application.candidate.cvUrl || undefined,
      },
    });

    revalidatePath(`/posizioni/${application.job.id}`);
    revalidatePath(`/archivio/${application.candidateId}`);

    return { ok: true };
  } catch (error) {
    console.error("[retryCvParsingAction] Errore:", error);
    return { ok: false, error: error instanceof Error ? error.message : "Errore nel retry" };
  }
}
