import { describe, expect, it, vi, beforeEach } from "vitest";
import { MembershipRole } from "@prisma/client";

const prismaMock = vi.hoisted(() => ({
  job: { create: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() },
  candidate: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock("@/utils/db", () => ({ default: prismaMock, dbUnscoped: prismaMock }));
vi.mock("@/utils/actions/shared", () => ({ authenticateAndRedirect: vi.fn() }));
vi.mock("@/utils/authz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/authz")>()),
  createAuditLogEntry: vi.fn(),
}));
vi.mock("@/utils/rate-limiter", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
}));

import { authenticateAndRedirect } from "@/utils/actions/shared";
import { applyToJobAction, createJobAction, updateJobAction } from "@/utils/actions/jobs";
import { serializeJsonLd } from "@/utils/jsonLd";
import { PUBLIC_JOB_WHERE } from "@/utils/publicJobs";

const valid = {
  title: "Magazziniere",
  company: "Azienda di prova",
  location: "Ragusa",
  description: "Descrizione di prova",
  requirements: "Requisiti di prova",
  responsibilities: "Mansioni di prova",
  benefits: "Benefit di prova",
  sector: "Logistica",
  status: "Aperto",
  mode: "Full-time",
} as any;
const forged = { organizationId: "altra-org", userId: "altro-utente", postedAt: new Date(0), isActive: false };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(authenticateAndRedirect).mockResolvedValue({ userId: "user-1", organizationId: "org-1", role: MembershipRole.OWNER });
  prismaMock.$transaction.mockImplementation(async (cb: any) => cb(prismaMock));
});

describe("dati strutturati dell'annuncio", () => {
  it("un testo con </script> non chiude il tag e resta invariato", () => {
    const data = { description: "</script><script>alert(1)</script>" };
    const out = serializeJsonLd(data);
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual(data);
  });
});

describe("validazione lato server degli annunci", () => {
  it("creazione: ignora i campi non previsti e usa autore e organizzazione della sessione", async () => {
    prismaMock.job.create.mockResolvedValue({ id: "job-1" });
    await createJobAction({ ...valid, ...forged });
    const data = prismaMock.job.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ title: "Magazziniere", organizationId: "org-1", userId: "user-1" });
    expect(data).not.toHaveProperty("postedAt");
    expect(data).not.toHaveProperty("isActive");
  });

  it("creazione: dati non validi, nessuna scrittura", async () => {
    expect(await createJobAction({ ...valid, title: "" })).toBeNull();
    expect(prismaMock.job.create).not.toHaveBeenCalled();
  });

  it("modifica: salva solo i campi inviati e previsti, senza valori predefiniti aggiunti", async () => {
    prismaMock.job.updateMany.mockResolvedValue({ count: 0 });
    await updateJobAction("job-1", { title: "Nuovo titolo", ...forged } as any);
    expect(prismaMock.job.updateMany.mock.calls[0][0].data).toEqual({ title: "Nuovo titolo" });
  });

  it("modifica: stato inesistente, nessuna scrittura", async () => {
    expect(await updateJobAction("job-1", { status: "Qualsiasi" } as any)).toBeNull();
    expect(prismaMock.job.updateMany).not.toHaveBeenCalled();
  });
});

describe("candidature su annunci non aperti", () => {
  const application = { jobId: "job-1", firstName: "A", lastName: "B", email: "prova@example.invalid", city: "Ragusa" };

  it("rifiutata, cercando solo tra gli annunci visibili sul sito", async () => {
    prismaMock.job.findFirst.mockResolvedValue(null);
    const result = await applyToJobAction(application);
    expect(result.ok).toBe(false);
    expect(prismaMock.job.findFirst.mock.calls[0][0].where).toEqual({ id: "job-1", ...PUBLIC_JOB_WHERE });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("id mancante: nessuna ricerca e nessuna scrittura", async () => {
    const result = await applyToJobAction({ ...application, jobId: undefined } as any);
    expect(result.ok).toBe(false);
    expect(prismaMock.job.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
