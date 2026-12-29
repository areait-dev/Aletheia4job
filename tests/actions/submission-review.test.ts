import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => {
  const db: any = {
    candidate: { findFirst: vi.fn(), updateMany: vi.fn() },
    candidateNote: { findFirst: vi.fn(), updateMany: vi.fn() },
  };
  db.$transaction = vi.fn(async (fn: any) => fn(db));
  return { db, auth: vi.fn(), audit: vi.fn() };
});
vi.mock("@/utils/db", () => ({ default: m.db, dbUnscoped: m.db }));
vi.mock("@/utils/authz", async (original) => ({
  ...(await original<typeof import("@/utils/authz")>()),
  getAuthContext: m.auth,
  createAuditLogEntry: m.audit,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { resolveSubmissionAction } from "@/utils/actions/submissions";

const invio = {
  form: "spontanea", status: "da_verificare", cvUrl: "org/nuovo.pdf",
  data: { firstName: "Altro", city: "Milano", phone: "999" },
};
const scheda = { id: "c1", firstName: "Mario", city: "Roma", phone: "111", cvUrl: "org/vecchio.pdf", notes: null, source: "Diretto" };
const salvato = () => JSON.parse(m.db.candidateNote.updateMany.mock.calls[0][0].data.content);

beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ userId: "u", organizationId: "org", role: "OWNER" });
  m.db.candidateNote.findFirst.mockResolvedValue({ id: "n1", candidateId: "c1", content: JSON.stringify(invio), createdAt: new Date() });
  m.db.candidateNote.updateMany.mockResolvedValue({ count: 1 });
  m.db.candidate.findFirst.mockResolvedValue(scheda);
});

describe("decisione dell'operatore", () => {
  it("copia solo i campi scelti; il CV precedente resta collegato", async () => {
    expect(await resolveSubmissionAction("n1", "aggiorna", ["city", "cv"])).toEqual({ ok: true });
    expect(m.db.candidate.updateMany.mock.calls[0][0].data).toEqual({ city: "Milano", cvUrl: "org/nuovo.pdf", resumeText: null });
    expect(salvato()).toMatchObject({ status: "aggiornata", cvUrl: "org/nuovo.pdf", previousCvUrl: "org/vecchio.pdf" });
    expect(m.audit).toHaveBeenCalled();
  });

  it("non aggiornare: la scheda non cambia e l'invio resta conservato", async () => {
    await resolveSubmissionAction("n1", "ignora", ["city", "cv"]);
    expect(m.db.candidate.updateMany).not.toHaveBeenCalled();
    expect(salvato()).toMatchObject({ status: "ignorata", cvUrl: "org/nuovo.pdf" });
  });

  it("campi non previsti (email, organizzazione) non si possono scrivere", async () => {
    await resolveSubmissionAction("n1", "aggiorna", ["email", "organizationId"]);
    expect(m.db.candidate.updateMany).not.toHaveBeenCalled();
  });

  it("sola lettura: rifiutato", async () => {
    m.auth.mockResolvedValue({ userId: "u", organizationId: "org", role: "VIEWER" });
    expect((await resolveSubmissionAction("n1", "aggiorna", ["city"])).ok).toBe(false);
    expect(m.db.candidate.updateMany).not.toHaveBeenCalled();
  });

  it("già deciso da un altro: non si tocca la scheda", async () => {
    m.db.candidateNote.updateMany.mockResolvedValue({ count: 0 });
    expect((await resolveSubmissionAction("n1", "aggiorna", ["city"])).ok).toBe(false);
    expect(m.db.candidate.updateMany).not.toHaveBeenCalled();
  });
});
