import { describe, expect, it, vi, beforeEach } from "vitest";
import { MembershipRole } from "@prisma/client";

const m = vi.hoisted(() => {
  const calls: string[] = [];
  const results: Record<string, unknown> = {};
  const args: Record<string, any> = {};
  const model = (name: string) =>
    new Proxy({}, { get: (_t, op: string) => vi.fn(async (a: any) => { calls.push(`${name}.${op}`); args[`${name}.${op}`] = a; return results[`${name}.${op}`] ?? null; }) });
  const db: any = new Proxy({}, {
    get: (_t, name: string) => (name === "$transaction" ? async (fn: any) => fn(db) : model(name)),
  });
  return { calls, results, args, db, auth: vi.fn(), sign: vi.fn(async () => "firma-1"), groq: vi.fn(), email: vi.fn(async () => true), cronofy: vi.fn(), token: vi.fn() };
});

vi.mock("@/utils/db", () => ({ default: m.db, dbUnscoped: m.db }));
vi.mock("@/utils/authz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/authz")>()),
  getAuthContext: m.auth,
  getCurrentUserPrimaryEmail: async () => "capo@x.it",
  createAuditLogEntry: vi.fn(),
}));
vi.mock("@/utils/email", () => ({ sendEmail: m.email }));
vi.mock("@/utils/integrations/dropboxSign", () => ({ sendSignatureRequest: m.sign }));
vi.mock("groq-sdk", () => ({ Groq: class { chat = { completions: { create: m.groq } }; } }));
vi.mock("@/utils/integrations/cronofy", () => ({
  getCronofyAccessTokenForUser: m.token, cronofyReadManagedEvents: m.cronofy,
  cronofyUpsertEvent: m.cronofy, cronofyDeleteEvent: m.cronofy, buildCronofyAuthorizeUrl: () => "https://cronofy.test/authorize",
}));
vi.mock("@/utils/signedState", () => ({ signState: () => "stato" }));

import { POST as inviaAllaFirma } from "@/app/api/documents/send-for-signature/route";
import { GET as leggiMembri, PATCH as cambiaRuolo, POST as invita } from "@/app/api/admin/members/route";
import { POST as estraiCv } from "@/app/api/extract-cv/route";
import { GET as collegaCalendario } from "@/app/api/integrations/cronofy/connect/route";
import * as members from "@/utils/actions/members";
import * as calendario from "@/utils/actions/cronofy";

const ruoli = Object.values(MembershipRole);
const GESTORI: MembershipRole[] = ["OWNER", "ADMIN"];
const come = (role: MembershipRole) => m.auth.mockResolvedValue({ userId: "io", organizationId: "mia", role });
const req = (body: unknown, method = "POST") => new Request("http://x.it/api", { method, body: JSON.stringify(body) }) as any;
const membro = (role: MembershipRole, userId = "altro") => ({ id: "m1", userId, organizationId: "mia", role });
const scritture = () => m.calls.filter((c) => /\.(create|update|updateMany|upsert|delete|deleteMany)$/.test(c));

beforeEach(() => {
  vi.clearAllMocks();
  m.calls.length = 0;
  for (const o of [m.results, m.args]) for (const k of Object.keys(o)) delete o[k];
  process.env.GROQ_API_KEY = "finta";
  m.groq.mockResolvedValue({ choices: [{ message: { content: "{}" } }] });
  m.token.mockResolvedValue({ accessToken: "t", tzid: "Europe/Rome", account: { calendarId: "c" } });
  m.cronofy.mockResolvedValue({ events: [] });
});

describe.each(ruoli)("ruolo %s", (role) => {
  beforeEach(() => come(role));
  const gestore = GESTORI.includes(role);
  const scrive = role !== "VIEWER";

  it(`invio alla firma: ${gestore ? "permesso" : "vietato"}`, async () => {
    m.results["document.findFirst"] = { id: "d1", title: "t", fileUrl: "u" };
    const res = await inviaAllaFirma(req({ documentId: "d1", signerEmail: "a@b.it", signerName: "A" }));
    expect(res.status).toBe(gestore ? 200 : 403);
    expect(m.sign).toHaveBeenCalledTimes(gestore ? 1 : 0);
    if (gestore) expect(m.args["document.findFirst"].where).toEqual({ id: "d1", organizationId: "mia" });
  });

  it(`membri e inviti: ${gestore ? "visibili" : "nascosti"}`, async () => {
    m.results["membership.findMany"] = [membro("OWNER")];
    m.results["membershipInvite.findMany"] = [{ token: "segreto" }];
    expect(await members.getTenantMembersAction()).toHaveLength(gestore ? 1 : 0);
    expect(await members.getPendingInvitesAction()).toHaveLength(gestore ? 1 : 0);
    expect((await leggiMembri()).status).toBe(gestore ? 200 : 403);
    if (!gestore) expect(m.calls).toEqual([]);
  });

  it("modifica di un OWNER: solo un OWNER", async () => {
    m.results["membership.findFirst"] = membro("OWNER");
    const api = await cambiaRuolo(req({ membershipId: "m1", role: "VIEWER" }, "PATCH"));
    const gestionale = await members.updateMemberRoleAction("m1", "VIEWER");
    expect(api.status).toBe(role === "OWNER" ? 200 : 403);
    expect(gestionale.ok).toBe(role === "OWNER");
    if (role !== "OWNER") expect(scritture()).toEqual([]);
  });

  it("nomina di un OWNER (cambio ruolo e inviti): solo un OWNER", async () => {
    m.results["membership.findFirst"] = membro("RECRUITER");
    m.results["membershipInvite.create"] = { id: "i1" };
    m.results["membershipInvite.findFirst"] = { id: "i1", email: "a@b.it", role: "OWNER" };
    const ok = role === "OWNER";
    expect((await cambiaRuolo(req({ membershipId: "m1", role: "OWNER" }, "PATCH"))).status).toBe(ok ? 200 : 403);
    expect((await members.updateMemberRoleAction("m1", "OWNER")).ok).toBe(ok);
    expect((await invita(req({ email: "a@b.it", role: "OWNER" }))).status).toBe(ok ? 201 : 403);
    expect((await members.createMemberInviteAction("a@b.it", "OWNER")).ok).toBe(ok);
    expect((await members.resendMemberInviteAction("i1")).ok).toBe(ok);
    if (!ok) expect(scritture()).toEqual([]);
  });

  it(`cambio di ruolo di un altro membro: ${gestore ? "permesso" : "vietato"}`, async () => {
    m.results["membership.findFirst"] = membro("RECRUITER");
    expect((await cambiaRuolo(req({ membershipId: "m1", role: "MANAGER" }, "PATCH"))).status).toBe(gestore ? 200 : 403);
    expect((await members.updateMemberRoleAction("m1", "MANAGER")).ok).toBe(gestore);
  });

  it(`estrazione dati dal CV: ${scrive ? "permessa" : "vietata"}`, async () => {
    const res = await estraiCv(req({ text: "x".repeat(60) }));
    expect(res.status).toBe(scrive ? 200 : 403);
    expect(m.groq).toHaveBeenCalledTimes(scrive ? 1 : 0);
  });

  it(`calendario: lettura sì, scrittura ${scrive ? "sì" : "no"}`, async () => {
    m.results["calendarEvent.findMany"] = [{ id: "e1", title: "t", startDate: new Date(0), endDate: new Date(0) }];
    m.results["calendarEvent.findUnique"] = { id: "e1", cronofyEventId: "c1" };
    m.results["calendarEvent.create"] = m.results["calendarEvent.update"] = { id: "evento-1", cronofyEventId: "c1" };
    expect(await calendario.getCronofyEventsAction()).toHaveLength(1);
    const dati = { summary: "s", start: "2027-01-01T10:00:00Z", end: "2027-01-01T11:00:00Z" };
    const esiti = [
      await calendario.createCronofyEventAction(dati),
      await calendario.updateCronofyEventAction("e1", dati),
      await calendario.deleteCronofyEventAction("e1"),
    ];
    expect(esiti.map((e) => e.success)).toEqual([scrive, scrive, scrive]);
    if (!scrive) expect(scritture()).toEqual([]);
    expect((await collegaCalendario(new Request("http://x.it/api") as any)).status).toBe(scrive ? 307 : 403);
  });
});

describe("senza login", () => {
  it("estrazione dati dal CV: rifiutata prima dell'AI", async () => {
    m.auth.mockResolvedValue(null);
    expect((await estraiCv(req({ text: "x".repeat(60) }))).status).toBe(401);
    expect(m.groq).not.toHaveBeenCalled();
  });
});

describe("accettazione di un invito", () => {
  it("non abbassa il ruolo di un proprietario", async () => {
    come("OWNER");
    m.results["membershipInvite.findFirst"] = { id: "i1", email: "capo@x.it", role: "VIEWER", organizationId: "mia" };
    m.results["membership.findUnique"] = membro("OWNER", "io");
    expect(await members.acceptMemberInviteAction("t")).toEqual({ ok: true });
    expect(m.args["membership.upsert"].update).toEqual({ role: "OWNER" });
  });
});
