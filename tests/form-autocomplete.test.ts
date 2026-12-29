import { describe, expect, it, vi } from "vitest";
import { createElement, type FC } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/utils/actions", () => ({}));
vi.mock("@/utils/supabase", () => ({ uploadCV: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), usePathname: () => "/" }));

import JobApplicationForm from "@/components/JobApplicationForm";
import SpontaneousApplicationForm from "@/components/SpontaneousApplicationForm";

const moduli = {
  "annuncio": createElement(JobApplicationForm, { jobId: "job-1", jobTitle: "Autista" }),
  "candidatura spontanea": createElement(SpontaneousApplicationForm),
  "incorporato": createElement(SpontaneousApplicationForm as FC<{ incorporata?: boolean }>, { incorporata: true }),
};

describe.each(Object.entries(moduli))("modulo %s", (_nome, modulo) => {
  it("indica al browser nome, cognome, email e telefono", () => {
    const html = renderToStaticMarkup(modulo);
    const campi = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0]);
    for (const [name, autocomplete] of [
      ["firstName", "given-name"],
      ["lastName", "family-name"],
      ["email", "email"],
      ["phone", "tel"],
    ]) {
      const campo = campi.find((c) => c.includes(`name="${name}"`));
      expect(campo, name).toMatch(new RegExp(`autocomplete="${autocomplete}"`, "i"));
    }
  });
});
