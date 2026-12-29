import { describe, expect, it, vi, beforeEach } from "vitest";
import { MembershipRole } from "@prisma/client";

const prismaMock = vi.hoisted(() => ({
  job: { findFirst: vi.fn(), delete: vi.fn() },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
}));

vi.mock("@/utils/db", () => ({ default: prismaMock, dbUnscoped: prismaMock }));
vi.mock("@/utils/actions/shared", () => ({ authenticateAndRedirect: vi.fn() }));
vi.mock("@/utils/authz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/authz")>()),
  createAuditLogEntry: vi.fn(),
}));

import { authenticateAndRedirect } from "@/utils/actions/shared";
import { createAuditLogEntry } from "@/utils/authz";
import { deleteJobAction } from "@/utils/actions/jobs";

const conCandidature = (n: number) => prismaMock.job.findFirst.mockResolvedValue({ _count: { applications: n } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(authenticateAndRedirect).mockResolvedValue({ userId: "user-1", organizationId: "org-1", role: MembershipRole.OWNER });
  prismaMock.$transaction.mockImplementation(async (cb: any) => cb(prismaMock));
  prismaMock.$queryRaw.mockResolvedValue([{ id: "job-1" }]);
  conCandidature(0);
});

describe("deleteJobAction", () => {
  it("non elimina una posizione con candidature e dice quante sono", async () => {
    conCandidature(3);
    expect(await deleteJobAction("job-1")).toEqual({ success: false, reason: "has_applications", applications: 3 });
    expect(prismaMock.job.delete).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("senza candidature elimina e registra l'operazione", async () => {
    expect(await deleteJobAction("job-1")).toEqual({ success: true });
    expect(prismaMock.job.delete).toHaveBeenCalledWith({ where: { id: "job-1", organizationId: "org-1" } });
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
  });

  it("blocca la riga prima di contare, nella stessa transazione della cancellazione", async () => {
    await deleteJobAction("job-1");
    const [testo, ...valori] = prismaMock.$queryRaw.mock.calls[0];
    expect(testo.join("?")).toContain("FOR UPDATE");
    expect(valori).toEqual(["job-1", "org-1"]);
    const ordine = [prismaMock.$queryRaw, prismaMock.job.findFirst, prismaMock.job.delete].map(
      (f) => f.mock.invocationCallOrder[0],
    );
    expect(ordine).toEqual([...ordine].sort((a, b) => a - b));
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it("non elimina posizioni di un'altra organizzazione o inesistenti", async () => {
    prismaMock.$queryRaw.mockResolvedValue([]);
    expect(await deleteJobAction("altra")).toEqual({ success: false, reason: "error" });
    expect(prismaMock.job.delete).not.toHaveBeenCalled();
  });

  it("il ruolo di sola lettura non elimina", async () => {
    vi.mocked(authenticateAndRedirect).mockResolvedValue({ userId: "user-1", organizationId: "org-1", role: MembershipRole.VIEWER });
    expect(await deleteJobAction("job-1")).toEqual({ success: false, reason: "forbidden" });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
