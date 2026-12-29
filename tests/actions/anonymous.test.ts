import { describe, expect, it, vi, beforeEach } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { MembershipRole } from "@prisma/client";

// Il database finto registra ogni operazione richiesta, qualunque sia il modello.
const m = vi.hoisted(() => {
  const calls: string[] = [];
  const results: Record<string, unknown> = {};
  const model = (name: string) =>
    new Proxy({}, { get: (_t, op: string) => vi.fn(async () => (calls.push(`${name}.${op}`), results[`${name}.${op}`] ?? null)) });
  const db: any = new Proxy({}, {
    get: (_t, name: string) => (name.startsWith("$") ? vi.fn(async () => (calls.push(name), [])) : model(name)),
  });
  return { calls, results, db, ai: vi.fn(), send: vi.fn(), auth: vi.fn(), funnel: vi.fn() };
});

vi.mock("@/utils/db", () => ({ default: m.db, dbUnscoped: m.db }));
vi.mock("@/utils/authz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/authz")>()),
  getAuthContext: m.auth,
}));
vi.mock("@/lib/aiCv", () => ({ parseCvWithAI: m.ai, scoreCandidateWithAI: m.ai }));
vi.mock("openai", () => ({ default: class { chat = { completions: { create: m.ai } }; } }));
vi.mock("@/utils/email", () => ({ sendEmail: m.send }));
vi.mock("@/inngest/client", () => ({ inngest: { send: m.send } }));
vi.mock("@/utils/actions/funnelEvents", () => ({ logFunnelEvent: m.funnel }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));

// Le funzioni che un visitatore può usare: aggiungerne una qui è una scelta esplicita.
const PUBBLICHE = [
  "applyToJobAction", "applySpontaneousApplicationAction", "applyTeacherLongListAction", // moduli pubblici
  "logApplyClickAction", // click su "Candidati ora"
  "getPublicJobsAction", "getPublicJobByIdAction", "resolvePublicJobSlugAction", // annunci sul sito
  "signUpOrganizationAction", // registrazione aziende, spenta da un interruttore sul server
];

// Tutto ciò che è esportato da un file "use server" è richiamabile dal browser.
const files = readdirSync("utils/actions").filter((f) => /^["']use server["']/.test(readFileSync(`utils/actions/${f}`, "utf8")));
const modules = await Promise.all(files.map((f) => import(`../../utils/actions/${f.replace(".ts", "")}.ts`)));
const actions = modules.flatMap((mod) => Object.entries(mod as Record<string, (...args: any[]) => Promise<any>>));
const riservate = actions.filter(([name]) => !PUBBLICHE.includes(name));

// Argomenti plausibili per qualsiasi funzione.
const args = () => [{ jobId: "1", candidateId: "1", title: "t" }, "1", "1"];
async function esito(fn: (...a: any[]) => Promise<any>) {
  try {
    return await fn(...args());
  } catch (error: any) {
    if (String(error?.digest).startsWith("NEXT_REDIRECT")) return "login";
    throw error;
  }
}
const rifiuto = (r: any) => r === "login" || r === null || r === false || r?.ok === false || r?.success === false;

beforeEach(() => {
  vi.clearAllMocks();
  m.calls.length = 0;
  for (const key of Object.keys(m.results)) delete m.results[key];
  m.auth.mockResolvedValue(null);
});

describe("chiamata anonima alle funzioni server", () => {
  it("il test vede tutte le funzioni", () => {
    expect(riservate.length).toBeGreaterThan(55);
    const nomi = actions.map(([name]) => name);
    for (const name of PUBBLICHE) expect(nomi).toContain(name);
    for (const name of ["getActiveJobsForFeed", "getPublicJobSlugMapAction", "processAICandidateAnalysis"]) {
      expect(nomi).not.toContain(name);
    }
  });

  it.each(riservate)("%s è rifiutata", async (_name, fn) => {
    expect(rifiuto(await esito(fn))).toBe(true);
    expect(m.calls).toEqual([]);
    expect(m.ai).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });
});

describe("funzioni AI", () => {
  const perNome = Object.fromEntries(actions);
  it.each(["parseCVAction", "generateJobDescriptionAction"])("%s: il ruolo di sola lettura non chiama l'AI", async (name) => {
    process.env.GROQ_API_KEY = "finta";
    m.auth.mockResolvedValue({ userId: "u", organizationId: "o", role: MembershipRole.VIEWER });
    await perNome[name]({ title: "t" }).catch((e: Error) => expect(e.message).toBe("Non autorizzato"));
    expect(m.ai).not.toHaveBeenCalled();
  });

  it("parseCVAction: chi può scrivere la usa come prima", async () => {
    m.auth.mockResolvedValue({ userId: "u", organizationId: "o", role: MembershipRole.RECRUITER });
    m.ai.mockResolvedValue({ firstName: "Ada" });
    expect(await perNome.parseCVAction("testo")).toEqual({ firstName: "Ada" });
  });
});

describe("click su Candidati ora, senza login", () => {
  const click = Object.fromEntries(actions).logApplyClickAction;

  it("annuncio non aperto o inesistente: non scrive", async () => {
    await click({ jobId: "bozza", organizationId: "org" });
    await click({});
    expect(m.funnel).not.toHaveBeenCalled();
  });

  it("annuncio aperto: registra con l'organizzazione dell'annuncio, non con quella ricevuta", async () => {
    m.results["job.findFirst"] = { organizationId: "org-vera" };
    await click({ jobId: "j1", organizationId: "org-falsa" });
    expect(m.funnel).toHaveBeenCalledWith({ organizationId: "org-vera", jobId: "j1", eventType: "apply_click" });
  });
});

describe("indirizzi degli annunci", () => {
  it("l'elenco pubblico ha solo gli annunci aperti, con id e indirizzo", async () => {
    const { getPublicJobSlugMap, getJobSlugMap } = await import("@/utils/publicJobSlugs");
    const base = { isActive: true, postToCareerPage: true };
    m.results["job.findMany"] = [
      { ...base, id: "a1", title: "Aperto", status: "Aperto" },
      { ...base, id: "b2", title: "Chiuso", status: "Chiuso" },
      { ...base, id: "c3", title: "Bozza", status: "Pending" },
      { ...base, id: "d4", title: "Nascosto", status: "Aperto", postToCareerPage: false },
    ];
    expect(await getPublicJobSlugMap()).toEqual([{ id: "a1", slug: "aperto-a1" }]);
    expect(await getJobSlugMap()).toHaveLength(4); // serve alla pagina "Posizione chiusa"
  });
});
