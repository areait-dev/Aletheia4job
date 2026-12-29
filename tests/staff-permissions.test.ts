import { describe, expect, it, vi, beforeEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MembershipRole } from "@prisma/client";

const m = vi.hoisted(() => {
  const calls: string[] = [];
  const rows: Record<string, any[]> = {};
  // Come Prisma: con "select" escono solo i campi richiesti, anche nelle relazioni.
  const pick = (row: any, select?: any): any =>
    !select ? row : Object.fromEntries(Object.entries(select).filter(([, v]) => v).map(([k, v]: [string, any]) => [k, v === true ? row[k] : pick(row[k], v.select)]));
  const apply = (row: any, a: any) =>
    a?.include ? { ...row, ...Object.fromEntries(Object.entries(a.include).map(([k, v]: [string, any]) => [k, pick(row[k], v.select)])) } : pick(row, a?.select);
  const model = (name: string) =>
    new Proxy({}, { get: (_t, op: string) => vi.fn(async (a: any) => {
      calls.push(`${name}.${op}`);
      if (op === "findMany") return (rows[name] ?? []).map((r) => apply(r, a));
      if (op === "findUnique" || op === "findFirst") return rows[name]?.[0] ?? null;
      return { id: "nuovo" };
    }) });
  const db: any = new Proxy({}, { get: (_t, name: string) => model(name) });
  return { calls, rows, db, auth: vi.fn() };
});

vi.mock("@/utils/db", () => ({ default: m.db, dbUnscoped: m.db }));
vi.mock("@/utils/authz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/authz")>()),
  getAuthContext: m.auth,
  createAuditLogEntry: vi.fn(),
  protectPageByRole: async (check: (r: MembershipRole) => boolean) => {
    const auth = await m.auth();
    if (!check(auth.role)) throw new Error("RIMANDO /dashboard");
    return auth;
  },
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), useRouter: () => ({ refresh: vi.fn() }) }));

import * as attendance from "@/utils/actions/attendance";
import * as onboarding from "@/utils/actions/onboarding";
import * as performance from "@/utils/actions/performance";
import * as documents from "@/utils/actions/documents";
import Dipendenti from "@/app/(dashboard)/dipendenti/page";
import Valutazioni from "@/app/(dashboard)/valutazioni/page";
import Presenze from "@/app/(dashboard)/presenze/page";
import Inserimento from "@/app/(dashboard)/inserimento/page";
import { getVisibleLinks } from "@/utils/links";

const ruoli = Object.values(MembershipRole);
const STAFF: MembershipRole[] = ["OWNER", "ADMIN", "MANAGER"];
const GESTORI: MembershipRole[] = ["OWNER", "ADMIN"];

const persona = {
  id: "e1", organizationId: "o", firstName: "Ada", lastName: "Prova", email: "privata@example.test", roleTitle: "Autista",
  department: null, managerName: null, hiredAt: null, status: "ACTIVE", createdAt: new Date(0), updatedAt: new Date(0),
  iban: "IT00X", taxCode: "XXXXXX00X00X000X", salary: 1000, address: "Via Prova 1", privatePhone: "333",
};
const assenza = (id: string, type: string) => ({ id, type, notes: "motivo riservato", status: "REQUESTED", startDate: new Date(0), endDate: new Date(0), employee: persona });

beforeEach(() => {
  m.calls.length = 0;
  m.rows.employee = [persona];
  m.rows.absence = [assenza("a1", "FERIE"), assenza("a2", "MALATTIA"), assenza("a3", "PERMESSO"), assenza("a4", "ALTRO")];
  m.rows.attendanceEntry = [{ id: "p1", date: new Date(0), minutesWorked: 480, employee: persona }];
  m.rows.onboardingTask = [{ id: "t1", title: "Attività", status: "TODO", employee: persona }];
  m.rows.review = [{ id: "r1", score: 4, summary: "bene", employee: persona, reviewCycle: { name: "Ciclo" } }];
  m.rows.reviewCycle = [{ id: "c1", name: "Ciclo", status: "ACTIVE" }];
  m.rows.document = [{ id: "d1", employee: persona }];
});

const html = async (page: () => Promise<any>) => renderToStaticMarkup(await page());
const RISERVATI = ["IT00X", "XXXXXX00X00X000X", "Via Prova 1", "privatePhone", "salary"];

describe.each(ruoli)("ruolo %s", (role) => {
  beforeEach(() => m.auth.mockResolvedValue({ userId: "u", organizationId: "o", role }));
  const staff = STAFF.includes(role);
  const gestore = GESTORI.includes(role);

  it(`dipendenti e dati collegati: ${staff ? (gestore ? "completi" : "senza contatti privati") : "nascosti"}`, async () => {
    const risposte = [
      await attendance.getEmployeesAction(),
      await attendance.getAbsencesAction(),
      await attendance.getAttendanceEntriesAction(),
      await onboarding.getOnboardingTasksAction(),
    ];
    expect(risposte.map((r) => r.length)).toEqual(staff ? [1, 4, 1, 1] : [0, 0, 0, 0]);
    const testo = JSON.stringify([...risposte, await documents.getDocumentsAction()]);
    expect(testo.includes("privata@example.test")).toBe(gestore);
    if (!gestore) for (const campo of RISERVATI) expect(testo).not.toContain(campo);
    if (!staff) expect(m.calls).not.toContain("employee.findMany");
  });

  it(`assenze: ${gestore ? "con tipo e motivo" : staff ? "solo date e stato (e ferie)" : "nascoste"}`, async () => {
    const assenze = await attendance.getAbsencesAction();
    if (gestore) expect(assenze.map((a) => a.type)).toEqual(["FERIE", "MALATTIA", "PERMESSO", "ALTRO"]);
    else if (staff) {
      expect(assenze.map((a) => a.type)).toEqual(["FERIE", null, null, null]);
      expect(assenze.every((a) => a.notes === null && a.status === "REQUESTED" && a.startDate)).toBe(true);
    } else expect(assenze).toEqual([]);
  });

  it(`valutazioni: ${gestore ? "visibili" : "nascoste"}`, async () => {
    expect(await performance.getReviewsAction()).toHaveLength(gestore ? 1 : 0);
    expect(await performance.getReviewCyclesAction()).toHaveLength(gestore ? 1 : 0);
  });

  it("scritture", async () => {
    const dati = { firstName: "a", lastName: "b", email: "c@d.it", roleTitle: "e" };
    expect((await attendance.createEmployeeAction(dati)).ok).toBe(gestore);
    expect((await performance.createReviewCycleAction({ name: "x" })).ok).toBe(gestore);
    const delloStaff = [
      await attendance.createAbsenceAction({ employeeId: "e1", type: "FERIE", startDate: "2027-01-01", endDate: "2027-01-02" }),
      await attendance.updateAbsenceStatusAction("a1", "APPROVED"),
      await attendance.deleteAbsenceAction("a1"),
      await attendance.upsertAttendanceEntryAction({ employeeId: "e1", date: "2027-01-01", minutesWorked: 60 }),
      await onboarding.createOnboardingTaskAction({ employeeId: "e1", title: "t" }),
      await onboarding.updateOnboardingTaskStatusAction("t1", "DONE"),
      await onboarding.deleteOnboardingTaskAction("t1"),
    ];
    expect(delloStaff.map((r) => r.ok)).toEqual(delloStaff.map(() => staff));
    if (!staff) expect(m.calls).toEqual([]);
  });

  it("pagine", async () => {
    for (const [page, permessa] of [[Dipendenti, staff], [Presenze, staff], [Inserimento, staff], [Valutazioni, gestore]] as const) {
      if (!permessa) await expect(html(page)).rejects.toThrow("RIMANDO");
      else {
        const testo = await html(page);
        expect(testo).not.toContain("motivo riservato");
        if (!gestore) expect(testo).not.toContain("privata@example.test");
      }
    }
    if (staff) expect((await html(Dipendenti)).includes("Aggiungi Dipendente")).toBe(gestore);
  });

  it("menu: nessuna voce verso pagine non permesse", () => {
    const voci = getVisibleLinks(role).map((l) => l.href);
    if (!staff) for (const p of ["/dipendenti", "/presenze", "/inserimento"]) expect(voci).not.toContain(p);
    if (!gestore) expect(voci).not.toContain("/valutazioni");
  });
});
