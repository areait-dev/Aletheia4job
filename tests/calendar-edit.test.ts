import { describe, expect, it, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => {
  const eventi: any[] = [];
  const corrisponde = (e: any, w: any): boolean =>
    Object.entries(w).every(([k, v]: [string, any]) => (k === "OR" ? v.some((o: any) => corrisponde(e, o)) : e[k] === v));
  const calendarEvent = {
    findMany: vi.fn(async ({ where }: any) => eventi.filter((e) => corrisponde(e, where))),
    findFirst: vi.fn(async ({ where }: any) => eventi.find((e) => corrisponde(e, where)) ?? null),
    update: vi.fn(async ({ where, data }: any) => Object.assign(eventi.find((e) => e.id === where.id), data)),
    delete: vi.fn(async ({ where }: any) => eventi.splice(eventi.findIndex((e) => e.id === where.id), 1)),
  };
  return { eventi, calendarEvent, upsert: vi.fn(), remove: vi.fn(), read: vi.fn() };
});

vi.mock("@/utils/db", () => ({ default: { calendarEvent: m.calendarEvent }, dbUnscoped: {} }));
vi.mock("@/utils/authz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/authz")>()),
  getAuthContext: async () => ({ userId: "io", organizationId: "mia", role: "RECRUITER" }),
}));
vi.mock("@/utils/integrations/cronofy", () => ({
  getCronofyAccessTokenForUser: async () => ({ accessToken: "t", tzid: "Europe/Rome", account: { calendarId: "c" } }),
  cronofyReadManagedEvents: m.read, cronofyUpsertEvent: m.upsert, cronofyDeleteEvent: m.remove,
}));

import * as calendario from "@/utils/actions/cronofy";

const dati = { summary: "Nuovo titolo", description: "nota", start: "2027-01-02T10:00:00Z", end: "2027-01-02T11:00:00Z" };
const evento = (id: string, userId: string) => ({ id, userId, organizationId: "mia", cronofyEventId: `app-${id}`, title: "t", description: "nota", startDate: new Date(0), endDate: new Date(0) });

beforeEach(() => {
  vi.clearAllMocks();
  m.eventi.splice(0, m.eventi.length, evento("loc1", "io"), evento("loc2", "altro"));
  m.read.mockResolvedValue({ events: [
    { event_id: "app-loc1", summary: "t", start: "2027-01-01T10:00:00Z" },
    { summary: "esterno", start: "2027-01-01T12:00:00Z" },
  ] });
});

describe("eventi del calendario", () => {
  it("si modifica con l'identificativo che l'elenco mostra", async () => {
    const [mostrato] = await calendario.getCronofyEventsAction();
    expect(mostrato).toMatchObject({ id: "app-loc1", editable: true, description: "nota" });
    expect(await calendario.updateCronofyEventAction(mostrato.id, dati)).toMatchObject({ success: true });
    expect(m.eventi[0]).toMatchObject({ title: "Nuovo titolo", description: "nota" });
    expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ eventId: "app-loc1" }));
  });

  it("gli eventi non creati qui non si possono modificare", async () => {
    const elenco = await calendario.getCronofyEventsAction();
    expect(elenco.filter((e) => e.editable).map((e) => e.id)).toEqual(["app-loc1"]);
  });

  it("quelli di un altro utente non si modificano né si eliminano", async () => {
    for (const id of ["loc2", "app-loc2"]) {
      expect((await calendario.updateCronofyEventAction(id, dati)).success).toBe(false);
      expect((await calendario.deleteCronofyEventAction(id)).success).toBe(false);
    }
    expect(m.eventi).toHaveLength(2);
    expect(m.upsert).not.toHaveBeenCalled();
    expect(m.remove).not.toHaveBeenCalled();
  });

  it("si elimina con l'identificativo dell'elenco", async () => {
    expect((await calendario.deleteCronofyEventAction("app-loc1")).success).toBe(true);
    expect(m.eventi.map((e) => e.id)).toEqual(["loc2"]);
  });
});
