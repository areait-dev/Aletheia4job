import { sendEmail } from "@/utils/email";

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Avviso interno per una nuova candidatura. La piattaforma è multi-tenant e il
// destinatario è uno solo: si avvisa solo per l'organizzazione pubblica
// (PUBLIC_SPONTANEOUS_ORG_ID), mai con i dati di candidati di altre aziende.
export async function notifyNewCv(params: {
  organizationId: string;
  candidateId: string;
  fullName: string;
  position: string;
  hasCv: boolean;
  /** Email già in archivio: la scheda non è stata modificata. */
  toVerify?: boolean;
}) {
  if (params.organizationId !== process.env.PUBLIC_SPONTANEOUS_ORG_ID) return;

  const to = (process.env.APPLICATION_NOTIFY_EMAIL || process.env.TEACHER_LONGLIST_NOTIFY_EMAIL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (to.length === 0) return;

  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://aletheia4job.it").replace(/\/+$/, "");

  await sendEmail({
    to,
    subject: `Nuova candidatura: ${params.fullName} (${params.position})`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937">
      <p><strong>${escapeHtml(params.fullName)}</strong> si è candidato per: ${escapeHtml(params.position)}.</p>
      ${params.toVerify ? "<p>Candidato già in archivio: nuovi dati inviati, da verificare.</p>" : ""}
      <p>CV allegato: ${params.hasCv ? "sì" : "no"}.</p>
      <p><a href="${base}/archivio/${params.candidateId}">Apri la scheda del candidato (accesso richiesto)</a></p>
    </div>`,
  });
}
