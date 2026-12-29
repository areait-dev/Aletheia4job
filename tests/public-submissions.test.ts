import { beforeEach, describe, expect, it, vi } from "vitest";

// Database in memoria con gli stessi vincoli di unicità di Postgres (email per organizzazione,
// una candidatura per candidato e annuncio).
const m = vi.hoisted(() => {
  const state = { candidates: [] as any[], applications: [] as any[], notes: [] as any[] };
  const p2002 = () => Object.assign(new Error("unique"), { code: "P2002" });
  const tick = () => new Promise((r) => setTimeout(r, 1));
  const writes: string[] = [];
  const db: any = {
    job: {
      findFirst: vi.fn(async () => ({
        organizationId: "org", userId: "u", title: "Docente", sector: "IT", category: null,
        locationInputType: "single", locationOptions: [],
      })),
    },
    candidate: {
      findMany: vi.fn(async ({ where }: any) => {
        await tick();
        return state.candidates.filter((c) => c.email.toLowerCase().includes(where.email.contains.toLowerCase())).map((c) => ({ ...c }));
      }),
      create: vi.fn(async ({ data }: any) => {
        await tick();
        if (state.candidates.some((c) => c.email === data.email)) throw p2002();
        const row = { id: `c${state.candidates.length + 1}`, ...data };
        state.candidates.push(row);
        writes.push("candidate.create");
        return row;
      }),
      update: vi.fn(async () => { writes.push("candidate.update"); }),
      updateMany: vi.fn(async () => { writes.push("candidate.updateMany"); }),
      upsert: vi.fn(async () => { writes.push("candidate.upsert"); }),
    },
    application: {
      findUnique: vi.fn(async ({ where }: any) => {
        const k = where.candidateId_jobId;
        return state.applications.find((a) => a.candidateId === k.candidateId && a.jobId === k.jobId) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        await tick();
        if (state.applications.some((a) => a.candidateId === data.candidateId && a.jobId === data.jobId)) throw p2002();
        const row = { id: `a${state.applications.length + 1}`, ...data };
        state.applications.push(row);
        return row;
      }),
    },
    candidateNote: { create: vi.fn(async ({ data }: any) => (state.notes.push(data), data)) },
    publicFunnelEvent: { create: vi.fn() },
  };
  db.$transaction = vi.fn(async (fn: any) => fn(db));
  return { state, writes, db, send: vi.fn(), email: vi.fn(), notify: vi.fn(), ip: { n: 0 } };
});

vi.mock("@/utils/db", () => ({ default: m.db, dbUnscoped: m.db }));
vi.mock("@/inngest/client", () => ({ inngest: { send: m.send } }));
vi.mock("@/utils/email", () => ({ sendEmail: m.email }));
vi.mock("@/utils/newCvNotification", () => ({ notifyNewCv: m.notify }));
vi.mock("@/utils/actions/funnelEvents", () => ({ logFunnelEvent: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));
// un IP diverso a ogni richiesta: il limite per IP ha i suoi test altrove
vi.mock("@/utils/rate-limiter", async (original) => ({
  ...(await original<typeof import("@/utils/rate-limiter")>()),
  getClientIp: () => `10.0.${Math.floor(m.ip.n / 250)}.${m.ip.n++ % 250}`,
}));

import { applyToJobAction } from "@/utils/actions/jobs";
import { applySpontaneousApplicationAction } from "@/utils/actions/candidates";
import { applyTeacherLongListAction } from "@/utils/actions/teachers";
import { parseSubmission, withMinimumDuration, submissionCvUrls } from "@/utils/publicSubmission";

const esistente = () => ({
  id: "vecchio", organizationId: "org", email: "mario.rossi@example.com", firstName: "Mario", lastName: "Rossi",
  phone: "111", city: "Roma", sector: "IT", cvUrl: "org/vecchio.pdf", notes: "nota dello staff", source: "Diretto",
});

const persona = { firstName: "Altro", lastName: "Nome", email: "mario.rossi@example.com", phone: "999", city: "Milano" };

const moduli: [string, (email: string, cv?: string) => Promise<any>][] = [
  ["annuncio", (email, cv = "org/nuovo.pdf") => applyToJobAction({ ...persona, email, jobId: "j1", cvUrl: cv })],
  ["spontanea (anche modulo incorporato)", (email, cv = "org/nuovo.pdf") =>
    applySpontaneousApplicationAction({ ...persona, email, sector: "Logistica", source: "sito Promotergroup", cvUrl: cv })],
  ["docenti", (email, cv = "org/nuovo.pdf") => applyTeacherLongListAction({
    fullName: "Altro Nome", email, phone: "+39 333 1234567", city: "Milano", profile: "Docente / Formatore",
    areas: ["Competenze digitali e informatica"], areasOther: "", deliveryModes: ["Online / videoconferenza"], deliveryOtherLocation: "",
    experience: "Dieci anni di insegnamento in aula e online.", cvUrl: cv,
    privacyAccepted: true, marketingAccepted: false,
  } as any)],
];

beforeEach(() => {
  vi.clearAllMocks();
  m.state.candidates.length = m.state.applications.length = m.state.notes.length = 0;
  m.writes.length = 0;
  process.env.PUBLIC_SPONTANEOUS_ORG_ID = "org";
  process.env.PUBLIC_SPONTANEOUS_USER_ID = "u";
});

describe.each(moduli)("modulo %s", (nome, invia) => {
  it("email nuova: crea il candidato, niente da verificare", async () => {
    expect(await invia("nuovo@example.com")).toEqual({ ok: true });
    expect(m.state.candidates).toHaveLength(1);
    expect(m.state.candidates[0].cvUrl).toBe("org/nuovo.pdf");
    expect(m.state.notes).toHaveLength(0);
    expect(m.state.applications).toHaveLength(nome === "annuncio" ? 1 : 0);
  });

  it.each([
    "mario.rossi@example.com",
    "  MARIO.Rossi@Example.COM  ",
  ])("email esistente (%j): la scheda non cambia, i dati restano a parte", async (email) => {
    m.state.candidates.push(esistente());
    expect(await invia(email)).toEqual({ ok: true });

    expect(m.writes).toEqual([]);
    expect(m.state.candidates).toEqual([esistente()]);
    expect(m.state.notes).toHaveLength(1);
    expect(m.state.notes[0]).toMatchObject({ candidateId: "vecchio", authorId: "modulo-pubblico" });
    expect(parseSubmission(m.state.notes[0].content)).toMatchObject({
      status: "da_verificare", cvUrl: "org/nuovo.pdf", data: { firstName: "Altro", city: "Milano" },
    });
    // mai la lettura automatica del CV, che riscriverebbe la scheda
    expect(m.send.mock.calls.map(([e]) => e.name)).toEqual(nome === "annuncio" ? ["cv/submission.received"] : []);
  });

  it("stessa risposta per email nuova, esistente e già candidata", async () => {
    const nuova = await invia("nuovo@example.com");
    m.state.candidates.push(esistente());
    const presente = await invia("mario.rossi@example.com");
    const ripetuta = await invia("mario.rossi@example.com");
    expect([presente, ripetuta]).toEqual([nuova, nuova]);
  });

  it("un CV di un'altra organizzazione è rifiutato allo stesso modo, che l'email esista o no", async () => {
    const nuova = await invia("nuovo@example.com", "altra/x.pdf");
    m.state.candidates.push({ ...esistente(), cvUrl: "altra/x.pdf" });
    expect(await invia("mario.rossi@example.com", "altra/x.pdf")).toEqual(nuova);
    expect(nuova.ok).toBe(false);
  });

  it("due invii insieme con un'email nuova: un solo candidato, nessuno dei due fallisce", async () => {
    const esiti = await Promise.all([invia("doppio@example.com", "org/uno.pdf"), invia("Doppio@example.com", "org/due.pdf")]);
    expect(esiti).toEqual([{ ok: true }, { ok: true }]);
    expect(m.state.candidates).toHaveLength(1);
    expect(m.state.applications.length).toBeLessThanOrEqual(1);
    // il file del secondo invio non va perso
    const files = [m.state.candidates[0].cvUrl, ...submissionCvUrls(m.state.notes.map((n) => n.content))];
    expect(files.sort()).toEqual(["org/due.pdf", "org/uno.pdf"]);
  });
});

describe("annuncio", () => {
  const [, invia] = moduli[0];

  it("candidato esistente: la nuova candidatura è collegata, senza analisi in attesa", async () => {
    m.state.candidates.push(esistente());
    await invia("mario.rossi@example.com");
    expect(m.state.applications).toEqual([expect.objectContaining({ candidateId: "vecchio", jobId: "j1", parsingStatus: "COMPLETED" })]);
  });

  it("già candidato: nessuna seconda candidatura, i nuovi dati restano da verificare", async () => {
    m.state.candidates.push(esistente());
    m.state.applications.push({ id: "a0", candidateId: "vecchio", jobId: "j1" });
    expect(await invia("mario.rossi@example.com")).toEqual({ ok: true });
    expect(m.state.applications).toHaveLength(1);
    expect(m.state.notes).toHaveLength(1);
    expect(m.email).toHaveBeenCalledTimes(1); // stessa conferma di un invio nuovo
  });

  it("un indirizzo simile (_ è un carattere jolly in SQL) non aggancia un altro candidato", async () => {
    m.state.candidates.push({ ...esistente(), email: "xmario.rossi@example.com" });
    await invia("mario.rossi@example.com");
    expect(m.state.candidates).toHaveLength(2);
    expect(m.state.notes).toHaveLength(0);
  });

  it("un errore interno non arriva al visitatore", async () => {
    m.db.$transaction.mockRejectedValueOnce(new Error("Unique constraint failed on email"));
    expect(await invia("nuovo@example.com")).toEqual({ ok: false, error: "Si è verificato un errore durante l'invio. Riprova." });
  });
});

describe("durata minima della risposta", () => {
  it("un esito rapido e un errore rapido aspettano comunque", async () => {
    vi.useFakeTimers();
    let finiti = 0;
    const a = withMinimumDuration(async () => 1, 3000).then(() => finiti++);
    const b = withMinimumDuration(async () => { throw new Error("x"); }, 3000).catch(() => finiti++);
    await vi.advanceTimersByTimeAsync(2999);
    expect(finiti).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([a, b]);
    expect(finiti).toBe(2);
    vi.useRealTimers();
  });
});
