import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const { findMany, findFirst } = vi.hoisted(() => ({ findMany: vi.fn(), findFirst: vi.fn() }));
vi.mock("@/utils/db", () => ({ default: {}, dbUnscoped: { job: { findMany, findFirst } } }));
vi.mock("@/utils/rate-limiter", () => ({ checkRateLimit: () => ({ allowed: true }), getClientIp: () => "127.0.0.1" }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));

import CareerJobPage, { generateMetadata } from "@/app/offerte-di-lavoro/[slug]/page";
import sitemap from "@/app/sitemap";
import { applyToJobAction } from "@/utils/actions/jobs";

// Condizioni semplici di Prisma, quanto basta per le query sugli annunci.
const matches = (row: any, where: any = {}) =>
  Object.entries(where).every(([key, cond]: [string, any]) =>
    cond && typeof cond === "object" ? row[key] !== cond.not : row[key] === cond,
  );

beforeEach(() => vi.clearAllMocks());

describe("annuncio chiuso", () => {
  const chiuso = { id: "3f9a2c1b-0000-4000-8000-000000000001", title: "Magazziniere", status: "Chiuso", isActive: true, postToCareerPage: true };
  const aperto = { ...chiuso, id: "7b1d0e22-0000-4000-8000-000000000002", title: "Autista", status: "Aperto" };
  const slug = "magazziniere-3f9a2c1b";

  beforeEach(() => {
    findMany.mockImplementation(async ({ where }: any = {}) => [chiuso, aperto].filter((j) => matches(j, where)));
    findFirst.mockImplementation(async ({ where }: any) => [chiuso, aperto].find((j) => matches(j, where)) ?? null);
  });

  it("mostra «Posizione chiusa» e il link alle offerte, senza modulo né dati di annuncio", async () => {
    const html = renderToStaticMarkup(await CareerJobPage({ params: { slug } }));
    expect(html).toMatch(/<h1[^>]*>Posizione chiusa<\/h1>/);
    expect(html).toContain('<main id="contenuto"');
    expect(html).toContain("Salta al contenuto");
    expect(html).toContain("Vedi le offerte aperte");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("ld+json");
  });

  it("noindex", async () => {
    expect(await generateMetadata({ params: { slug } })).toMatchObject({ robots: { index: false } });
  });

  it("fuori dalla sitemap", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/autista-7b1d0e22"))).toBe(true);
    expect(urls.some((u) => u.includes("magazziniere"))).toBe(false);
  });

  it("candidatura rifiutata dal server", async () => {
    const result = await applyToJobAction({ jobId: chiuso.id, firstName: "A", lastName: "B", email: "prova@example.invalid", city: "Ragusa" });
    expect(result).toEqual({ ok: false, error: "Posizione non trovata o non più aperta" });
  });
});

describe("pagina di un annuncio", () => {
  it("titolo modificato su un annuncio nuovo: redirect permanente 308 al nuovo indirizzo", async () => {
    const job = { id: "3f9a2c1b-0000-4000-8000-000000000001", title: "Magazziniere esperto", status: "Aperto", isActive: true, postToCareerPage: true };
    findMany.mockResolvedValue([job]);
    findFirst.mockResolvedValue(job);

    await expect(CareerJobPage({ params: { slug: "magazziniere-3f9a2c1b" } })).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/offerte-di-lavoro/magazziniere-esperto-3f9a2c1b;308;",
    });
  });
});
