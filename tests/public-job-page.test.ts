import { describe, expect, it, vi } from "vitest";

const { findMany, findFirst } = vi.hoisted(() => ({ findMany: vi.fn(), findFirst: vi.fn() }));
vi.mock("@/utils/db", () => ({ default: {}, dbUnscoped: { job: { findMany, findFirst } } }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));

import CareerJobPage from "@/app/offerte-di-lavoro/[slug]/page";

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
