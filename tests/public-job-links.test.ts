import { describe, expect, it, vi, beforeEach } from "vitest";
import online from "./fixtures/annunci-online.json";

// Solo dati simulati: nessuna connessione a un database.
const { findMany, findFirst } = vi.hoisted(() => ({ findMany: vi.fn(), findFirst: vi.fn() }));
vi.mock("@/utils/db", () => ({ default: {}, dbUnscoped: { job: { findMany, findFirst } } }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));

import { resolvePublicJobSlugAction } from "@/utils/actions/jobs";
import { buildJobSlugMap } from "@/utils/jobSlug";

type FakeJob = { id: string; title: string; status?: string; isActive?: boolean; postToCareerPage?: boolean };
let jobs: FakeJob[] = [];
const full = (j: FakeJob) => ({ status: "Aperto", isActive: true, postToCareerPage: true, ...j });

beforeEach(() => {
  jobs = online.map(({ id, title }) => ({ id, title }));
  findMany.mockImplementation(async () => jobs.map(full));
  findFirst.mockImplementation(async ({ where }: any) => jobs.map(full).find((j) => j.id === where.id) ?? null);
});

const slugOf = (id: string) => buildJobSlugMap(jobs).find((e) => e.id === id)!.slug;
const primoSoccorso = online.filter((j) => j.slug.startsWith("docente-corso-primo-soccorso-"));
const nuovo = { id: "3f9a2c1b-0000-4000-8000-000000000001", title: "Magazziniere" };

describe("indirizzi degli annunci", () => {
  it("i 44 indirizzi attuali aprono lo stesso annuncio di oggi", async () => {
    expect(online).toHaveLength(44);
    for (const { id, slug } of online) {
      expect(await resolvePublicJobSlugAction(slug)).toMatchObject({ id, canonicalSlug: slug, closed: false });
    }
  });

  it("se cambia il titolo di un annuncio già online, l'indirizzo resta quello congelato", () => {
    jobs[0].title = "Titolo del tutto diverso";
    expect(slugOf(online[0].id)).toBe(online[0].slug);
  });

  it("chiudendo o riaprendo un annuncio con titolo doppio, l'altro non cambia indirizzo", async () => {
    expect(primoSoccorso).toHaveLength(2);
    const [primo, altro] = primoSoccorso;
    for (const status of ["Chiuso", "Aperto"]) {
      jobs.find((j) => j.id === primo.id)!.status = status;
      expect(await resolvePublicJobSlugAction(altro.slug)).toMatchObject({ id: altro.id, canonicalSlug: altro.slug });
      expect(await resolvePublicJobSlugAction(primo.slug)).toMatchObject({ id: primo.id, closed: status === "Chiuso" });
    }
  });

  it("pubblicando un annuncio con un titolo già usato, quello esistente non cambia", () => {
    const prima = buildJobSlugMap(jobs);
    jobs.push({ id: nuovo.id, title: online[0].title });
    expect(buildJobSlugMap(jobs).slice(0, prima.length)).toEqual(prima);
    expect(slugOf(nuovo.id)).toMatch(/-3f9a2c1b$/);
  });

  it("stesso codice breve: il secondo si allunga e il primo non cambia", async () => {
    const gemello = { id: "3f9a2c1b-7777-4000-8000-000000000002", title: "Magazziniere" };
    jobs.push(nuovo, gemello);
    expect(slugOf(nuovo.id)).toBe("magazziniere-3f9a2c1b");
    expect(slugOf(gemello.id)).toBe("magazziniere-3f9a2c1b7");
    expect(await resolvePublicJobSlugAction("magazziniere-3f9a2c1b")).toMatchObject({ id: nuovo.id });
    expect(await resolvePublicJobSlugAction("magazziniere-3f9a2c1b7")).toMatchObject({ id: gemello.id });
  });

  it.each(["magazziniere-deadbeef", "magazziniere-3f9a2c1b0", "magazziniere", "annuncio-inesistente"])(
    "indirizzo sconosciuto %s: nessun annuncio",
    async (slug) => {
      jobs.push(nuovo);
      expect(await resolvePublicJobSlugAction(slug)).toBeNull();
    },
  );

  it.each([
    ["Chiuso", true],
    ["In corso", true],
    ["Pending", null],
    ["Qualsiasi", null],
  ])("stato %s", async (status, closed) => {
    jobs.push({ ...nuovo, status });
    const result = await resolvePublicJobSlugAction("magazziniere-3f9a2c1b");
    expect(result?.closed ?? null).toBe(closed);
  });

  it("annuncio non pubblicato sul sito o disattivato: nessun risultato", async () => {
    jobs.push({ ...nuovo, postToCareerPage: false });
    expect(await resolvePublicJobSlugAction("magazziniere-3f9a2c1b")).toBeNull();
    jobs[jobs.length - 1] = { ...nuovo, isActive: false };
    expect(await resolvePublicJobSlugAction("magazziniere-3f9a2c1b")).toBeNull();
  });
});
