import { describe, expect, it, vi, beforeAll } from "vitest";
import { readdirSync } from "node:fs";
import { NextRequest } from "next/server";
// @ts-expect-error modulo interno di Next, senza tipi: è quello che usa per il matcher
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";

const getUser = vi.hoisted(() => vi.fn(async () => ({ data: { user: null } })));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser } }) }));

import { appSections } from "@/utils/appSections";
import { updateSession } from "@/utils/supabase/middleware";
import { isAppRoute } from "@/utils/appRoutes";
import { config } from "@/middleware";

beforeAll(() => {
  process.env.APP_SECTIONS = JSON.stringify(appSections(process.cwd()));
});

// Tutte le route di app/, lette dalle cartelle: una nuova entra da sola nel test.
function routes(dir = "app", url = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return routes(`${dir}/${e.name}`, e.name.startsWith("(") ? url : `${url}/${e.name}`);
    return /^(page|route)\.tsx?$/.test(e.name) ? [url || "/"] : [];
  });
}
const concrete = (route: string) => route.replace(/\[\[\.\.\.\w+\]\]/g, "x").replace(/\[\w+\]/g, "123");

// Le route che un visitatore può aprire: aggiungerne una qui è una scelta esplicita.
const PUBBLICHE = [
  "/", "/api/public/annunci", "/api/public/jobs", "/api/upload-cv", "/auth/callback",
  "/aziende/privacy-azienda", "/aziende/registrati", "/aziende/termini", "/cookie-policy",
  "/diventa-docente", "/invito/[token]", "/login", "/offerte-di-lavoro/[slug]", "/privacy-policy",
  "/registrazione", "/reimposta-password",
  "/incorpora/candidatura-spontanea", // modulo pubblico per l'iframe
];
// Escluse dal middleware: si autenticano da sole (chiave Inngest, segreto interno).
const FUORI_MIDDLEWARE = ["/api/inngest", "/api/internal/queue-cv-processing"];

const PROTETTE = routes().filter((r) => !PUBBLICHE.includes(r) && !FUORI_MIDDLEWARE.includes(r));

const matcher = pathToRegexp(config.matcher[0]);
const controllato = (path: string) => matcher.test(path.split("?")[0]);

const encode = (s: string) => `%${s.charCodeAt(0).toString(16)}`;
function varianti(route: string): string[] {
  const p = concrete(route);
  const [, primo, ...resto] = p.split("/");
  return [
    p, `${p}/`, `/${p}`, p.replace(/\//g, "//"),
    `/${[encode(primo) + primo.slice(1), ...resto].join("/")}`,
    `${p}/sotto/pagina`, `${p}.png`, `${p}/foto.jpg`,
    `${p}?id=1&_rsc=1`, `${p}?redirect=/`, `${p}%2F`, `${p}%00`,
  ];
}

// Senza login: rimandato al login, oppure il multiposting spento che risponde 404.
async function bloccato(path: string) {
  const res = await updateSession(new NextRequest(`http://localhost${path}`));
  return res.headers.get("location")?.startsWith("http://localhost/login") || res.status === 404;
}

describe("visitatore non autenticato", () => {
  it("l'elenco delle route protette è quello atteso", () => {
    expect(PROTETTE.length).toBeGreaterThan(30);
    expect(PROTETTE).toContain("/posizioni/[id]");
    expect(PROTETTE).toContain("/api/leads/all-data");
    expect(PROTETTE).toContain("/reimposta-password/nuova");
  });

  it.each(PROTETTE)("%s resta chiusa in tutte le varianti", async (route) => {
    for (const path of varianti(route)) {
      // /dashboard.png è un'immagine al primo livello, che il middleware non guarda:
      // va bene solo perché non è una route.
      if (!controllato(path)) {
        expect(path, `middleware saltato: ${path}`).toMatch(/^\/[^/]+\.(png|jpg)$/);
        expect(routes().map(concrete)).not.toContain(path);
        continue;
      }
      expect(await bloccato(path), path).toBe(true);
    }
  });

  // In maiuscolo l'indirizzo non esiste (Next distingue): può arrivare solo al 404.
  it.each(PROTETTE)("%s in maiuscolo non corrisponde a nessuna route", async (route) => {
    const maiuscolo = concrete(route).toUpperCase();
    if (!(await bloccato(maiuscolo))) expect(routes().map(concrete)).not.toContain(maiuscolo);
  });

  it("una sezione nuova è protetta anche se nessuno la elenca", async () => {
    const prima = process.env.APP_SECTIONS!;
    process.env.APP_SECTIONS = JSON.stringify([...JSON.parse(prima), "sezione-nuova", "registrazione-interna", "login-admin"]);
    for (const path of ["/sezione-nuova", "/registrazione-interna", "/login-admin/x"]) {
      expect(await bloccato(path), path).toBe(true);
    }
    process.env.APP_SECTIONS = prima;
  });

  it("se l'elenco manca, o c'è una cartella dinamica al primo livello, tutto è protetto", () => {
    const prima = process.env.APP_SECTIONS!;
    for (const valore of [undefined, "", "[]", '["[slug]"]']) {
      if (valore === undefined) delete process.env.APP_SECTIONS;
      else process.env.APP_SECTIONS = valore;
      expect(isAppRoute("/qualunque"), String(valore)).toBe(true);
    }
    process.env.APP_SECTIONS = prima;
  });

  it("sono escluse dal middleware solo le immagini al primo livello", () => {
    expect(controllato("/logo-brand.png")).toBe(false);
    expect(controllato("/posizioni/x.png")).toBe(true);
  });
});
