import { describe, expect, it, vi, beforeEach } from "vitest";
import { readdirSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

const getUser = vi.hoisted(() => vi.fn());
const pathname = vi.hoisted(() => ({ value: "/pagina-inesistente" }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser } }) }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));

import NotFound from "@/app/not-found";
import { updateSession } from "@/utils/supabase/middleware";
import { APP_ROUTE_SEGMENTS } from "@/utils/appRoutes";

const visita = (path: string) => updateSession(new NextRequest(`http://localhost${path}`));

beforeEach(() => getUser.mockResolvedValue({ data: { user: null } }));

// Cartelle di primo livello di app/, attraversando i gruppi "(...)".
function segmenti(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .flatMap((e) => (e.name.startsWith("(") ? segmenti(`${dir}/${e.name}`) : [e.name]));
}

describe("pagina 404", () => {
  it("è in italiano e porta alle offerte", () => {
    const html = renderToStaticMarkup(createElement(NotFound));
    expect(html).toContain("Pagina non trovata");
    expect(html).toContain('href="/"');
    expect(html).toContain("Vedi le offerte aperte");
  });

  it("un indirizzo inesistente non viene mandato al login", async () => {
    for (const path of ["/pagina-inesistente", "/a/b/c", "/offerte-di-lavoro/x/y"]) {
      const res = await visita(path);
      expect(res.status, path).toBe(200); // prosegue fino a Next, che risponde 404
      expect(res.headers.get("location"), path).toBeNull();
    }
  });

  it("le pagine riservate continuano a chiedere il login", async () => {
    for (const path of ["/dashboard", "/posizioni/123", "/contenuti", "/api/payroll/export", "/%64ashboard"]) {
      const res = await visita(path);
      expect(res.headers.get("location"), path).toBe("http://localhost/login");
    }
  });

  it("l'elenco dei percorsi coincide con le cartelle di app/", () => {
    expect([...APP_ROUTE_SEGMENTS].sort()).toEqual(segmenti("app").sort());
  });
});
