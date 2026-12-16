import { logger } from "@/utils/logger";

// Invio via API REST di Resend (nessuna dipendenza aggiuntiva).
// Restituisce false se l'email non è partita; il motivo finisce nei log.
export async function sendEmail({ to, subject, html }: { to: string | string[]; subject: string; html: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from) {
    logger.warn("Email non inviata: RESEND_API_KEY / RESEND_FROM_EMAIL mancanti.", { subject });
    return false;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: Array.isArray(to) ? to : [to], subject, html }),
      // Chi chiama attende l'esito: Resend lento non deve bloccare il form.
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      logger.error("Invio email fallito", { subject, status: res.status, body: await res.text() });
      return false;
    }
    return true;
  } catch (error) {
    logger.error("Invio email fallito", error);
    return false;
  }
}
