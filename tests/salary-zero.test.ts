import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const m = vi.hoisted(() => ({ job: {} as Record<string, unknown> }));
vi.mock("@/utils/actions", () => ({
  getPublicJobByIdAction: async () => m.job,
  resolvePublicJobSlugAction: async () => ({ id: "j1", canonicalSlug: "autista-j1", title: "Autista", closed: false }),
  getPublicJobsAction: async () => [m.job],
}));
vi.mock("@/utils/publicJobSlugs", () => ({ getPublicJobSlugMap: async () => [{ id: "j1", slug: "autista-j1" }] }));
vi.mock("@/utils/actions/funnelEvents", () => ({ logFunnelEvent: vi.fn() }));
vi.mock("@/utils/actions/funnelTracking", () => ({ logApplyClickAction: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(), permanentRedirect: vi.fn(),
  usePathname: () => "/", useRouter: () => ({}), useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/JobApplicationForm", () => ({ default: () => null }));

import CareerJobPage from "@/app/offerte-di-lavoro/[slug]/page";
import CareersPage from "@/app/page";
import { createAndEditJobSchema, updateJobSchema } from "@/utils/types";
import { positiveAmount } from "@/utils/salary";
import { buildIndeedXmlFeed, buildAggregatorXmlFeed } from "@/utils/aggregator";
import { mapJobToLinkedInDto } from "@/utils/linkedin-feed-generator";

const job = (salaryMin: number | null, salaryMax: number | null) => ({
  id: "j1", organizationId: "o1", title: "Autista", company: "Azienda", location: "Ragusa", sector: "Logistica",
  mode: "Full-time", description: "Descrizione", requirements: "Requisiti", responsibilities: null, benefits: null,
  salary: null, salaryMin, salaryMax, salaryCurrency: "EUR", salaryInterval: "Yearly", salaryText: null,
  experienceLevel: "Mid Level", postedAt: new Date("2026-01-01"), expiresAt: null, locationInputType: "single",
  locationOptions: [],
});

const annuncio = async () => renderToStaticMarkup(await CareerJobPage({ params: { slug: "autista-j1" } }));
const home = async () => renderToStaticMarkup(await CareersPage({ searchParams: {} }));
// Testo di un elemento composto dal solo "0".
const zeroIsolato = />\s*0\s*k?</;

describe.each([["zero", 0, 0], ["vuoto", null, null]])("retribuzione %s", (_n, min, max) => {
  it("annuncio: né zero né riquadro, e nessuna retribuzione nei dati strutturati", async () => {
    m.job = job(min, max);
    const html = await annuncio();
    expect(html).not.toContain("RAL");
    expect(html).not.toContain("baseSalary");
    expect(html).not.toMatch(zeroIsolato);
  });

  it("home: né zero né euro", async () => {
    m.job = job(min, max);
    const html = await home();
    expect(html).not.toContain("lucide-euro");
    expect(html).not.toMatch(zeroIsolato);
  });

  it("feed: nessuno zero pubblicato", () => {
    for (const xml of [buildIndeedXmlFeed([job(min, max) as any], "https://x.it"), buildAggregatorXmlFeed("jooble", [job(min, max) as any], "https://x.it")]) {
      expect(xml).toContain("<salary>Non specificato</salary>");
    }
    expect(mapJobToLinkedInDto(job(min, max) as any, {} as any).salary).toBeUndefined();
  });
});

describe("retribuzione reale", () => {
  it("annuncio, home e dati strutturati la mostrano", async () => {
    m.job = job(25000, 30000);
    const html = await annuncio();
    expect(html).toContain("€25k – €30k");
    expect(html).toContain('"minValue":25000,"maxValue":30000');
    expect(await home()).toContain("25k - 30k");
  });

  it("con un solo estremo non compare lo zero dell'altro", async () => {
    m.job = job(0, 30000);
    const html = await annuncio();
    expect(html).toContain("fino a €30k");
    expect(html).not.toContain('"minValue"');
    const h = await home();
    expect(h).toContain("30k");
    expect(h).not.toMatch(zeroIsolato);
  });
});

describe("modulo della posizione", () => {
  const base = { title: "Autista", company: "Azienda", location: "Ragusa", description: "Descrizione di prova", requirements: "Requisiti di prova", responsibilities: "Mansioni di prova", benefits: "Benefit di prova", sector: "Logistica", status: "Aperto", mode: "Full-time" };
  const campi = (v: unknown) => ({ salary: v, salaryMin: v, salaryMax: v });

  it.each(["", "  ", null])("campo vuoto (%j): salvato vuoto", (v) => {
    expect(createAndEditJobSchema.parse({ ...base, ...campi(v) })).toMatchObject(campi(null));
    expect(updateJobSchema.parse(campi(v))).toMatchObject(campi(null));
  });

  it("campo non toccato: non viene modificato", () => {
    expect(updateJobSchema.parse({ title: "Altro" })).not.toHaveProperty("salaryMin");
  });

  it("valori scritti: restano", () => {
    expect(updateJobSchema.parse(campi("25000"))).toMatchObject(campi(25000));
    expect(updateJobSchema.parse(campi("0"))).toMatchObject(campi(0));
  });
});

describe("importo mostrato in archivio ed esportazione", () => {
  it.each([[0, undefined], [null, undefined], [undefined, undefined], [28000, 28000]])("%s -> %s", (v, atteso) => {
    expect(positiveAmount(v)).toBe(atteso);
  });
});
