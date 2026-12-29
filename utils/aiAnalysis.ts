import prisma from "./db";
import { extractTextFromUrl } from "./cv-extraction";
import { scoreCandidateWithAI } from "@/lib/aiCv";

/**
 * Analisi AI di un candidato. Modulo server "normale", NON "use server": non controlla
 * utente né ruolo, quindi va chiamata solo dopo averli controllati.
 */
export async function processAICandidateAnalysis(candidateId: string, jobId: string) {
  try {
    console.log('[AI] processAICandidateAnalysis called with:', { candidateId, jobId });

    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
      select: { id: true, cvUrl: true, resumeText: true, organizationId: true }
    });

    if (!candidate) {
      console.warn('[AI] Candidate not found for ID:', candidateId);
      return { ok: false, error: "Candidato o Job non trovato" };
    }

    const job = await prisma.job.findUnique({
      where: { id: jobId },
      select: { title: true, requirements: true, description: true }
    });

    if (!job) {
      console.warn('[AI] Job not found for ID:', jobId);
      return { ok: false, error: "Candidato o Job non trovato" };
    }
    if (!candidate.cvUrl && !candidate.resumeText) return { ok: false, error: "Il candidato non ha un CV caricato" };

    // 2. Estrai testo se non presente
    let text = candidate.resumeText;
    if (!text && candidate.cvUrl) {
      console.log('🔄 [AI] Estrazione testo dal CV...');
      const extractionResult = await extractTextFromUrl(candidate.cvUrl);
      
      if (extractionResult.success) {
        text = extractionResult.text;
        await prisma.candidate.update({
          where: { id: candidateId },
          data: { resumeText: text }
        });
        console.log('✅ [AI] Testo estratto e salvato');
      } else {
        console.warn('⚠️ [AI] Estrazione testo fallita:', extractionResult.error);
        // Non blocchiamo, ma restituiamo un errore gestito
        return { ok: false, error: extractionResult.error };
      }
    }

    if (!text) {
      console.warn('⚠️ [AI] Nessun testo disponibile per l\'analisi');
      return { ok: false, error: "Nessun testo disponibile per l'analisi" };
    }

    // 3. Calcolo matching score (prompt condiviso in lib/aiCv.ts)
    const result = await scoreCandidateWithAI(text, job);

    // 4. Aggiorna il record Candidate (score generale)
    await prisma.candidate.update({
      where: { id: candidateId },
      data: {
        matchingScore: result.matchingScore,
        matchedKeywords: result.matchedKeywords,
        missingKeywords: result.missingKeywords,
        recommendation: result.recommendation
      }
    });

    // 5. Aggiorna anche l'Application specifica (score per posizione)
    await prisma.application.updateMany({
      where: { candidateId, jobId, organizationId: candidate.organizationId },
      data: {
        matchingScore: result.matchingScore,
        matchedKeywords: result.matchedKeywords,
        missingKeywords: result.missingKeywords,
        recommendation: result.recommendation
      }
    });

    return { ok: true, data: result };

  } catch (error) {
    console.error('Error in processAICandidateAnalysis:', error);
    return { ok: false, error: error instanceof Error ? error.message : "Errore analisi AI" };
  }
}
