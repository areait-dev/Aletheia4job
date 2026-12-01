import { describe, expect, it, vi, beforeEach } from "vitest";

// Solo dati simulati: il client del database è sostituito per intero e le URL
// puntano a un indirizzo inesistente, così nessuna connessione reale è possibile.
const { findMany } = vi.hoisted(() => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/nessun_db";
  process.env.DIRECT_URL = process.env.DATABASE_URL;
  return { findMany: vi.fn() };
});

vi.mock("@/utils/db", () => ({ default: {}, dbUnscoped: { job: { findMany } } }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));

import { GET } from "@/app/api/public/annunci/route";
import { toEmploymentType } from "@/utils/publicJobs";

type FakeJob = {
  id: string;
  title: string;
  company: string;
  location: string;
  mode: string;
  postedAt: Date | null;
  expiresAt: Date | null;
  isActive: boolean;
  status: string;
  postToCareerPage: boolean;
  // Campo riservato: non deve mai comparire nella risposta.
  userId: string;
};

function job(id: string, extra: Partial<FakeJob> = {}): FakeJob {
  return {
    id,
    title: `Annuncio ${id}`,
    company: "Società Prova S.p.A.",
    location: "Ragusa",
    mode: "Full-time",
    postedAt: new Date("2026-01-10T10:00:00Z"),
    expiresAt: null,
    isActive: true,
    status: "Aperto",
    postToCareerPage: true,
    userId: "utente-riservato",
    ...extra,
  };
}

// Interprete minimo delle sole condizioni Prisma usate dalle query pubbliche.
// Una condizione sconosciuta fa fallire il test invece di essere ignorata.
function matches(row: any, where: any): boolean {
  return Object.entries(where).every(([key, cond]: [string, any]) => {
    if (key === "OR") return cond.some((c: any) => matches(row, c));
    if (cond === null || typeof cond !== "object") return row[key] === cond;
    if ("not" in cond) return row[key] !== cond.not;
    if ("gt" in cond) return row[key] !== null && row[key] > cond.gt;
    throw new Error(`Condizione non gestita dal test: ${key}`);
  });
}

let rows: FakeJob[] = [];

findMany.mockImplementation(async ({ where, orderBy, select }: any) => {
  const direction = Array.isArray(orderBy) ? orderBy[0].postedAt : orderBy.postedAt;
  return rows
    .filter((r) => matches(r, where))
    .sort((a, b) => ((a.postedAt?.getTime() ?? 0) - (b.postedAt?.getTime() ?? 0)) * (direction === "asc" ? 1 : -1))
    .map((r: any) => Object.fromEntries(Object.keys(select).map((k) => [k, r[k]])));
});

async function call(query = "") {
  const res = await GET(new Request(`http://localhost/api/public/annunci${query}`));
  return { res, body: await res.json() };
}

const titles = (body: any) => body.annunci.map((a: any) => a.titolo);

describe("GET /api/public/annunci", () => {
  beforeEach(() => {
    rows = [];
  });

  it("restituisce solo i campi previsti, con url e date in formato ISO", async () => {
    rows = [
      job("a", {
        title: "Impiegato Amministrativo ",
        postedAt: new Date("2026-11-30T23:30:00Z"),
        expiresAt: new Date("2099-12-31T00:00:00Z"),
      }),
    ];
    const { res, body } = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=3600");
    expect(body).toEqual({
      annunci: [
        {
          titolo: "Impiegato Amministrativo",
          societa: "Società Prova S.p.A.",
          url: "https://www.aletheia4job.it/offerte-di-lavoro/impiegato-amministrativo",
          data: "2026-12-01", // le 23:30 UTC sono già il giorno dopo in Italia
          scadenza: "2099-12-31",
          sede: "Ragusa",
          contratto: "FULL_TIME",
        },
      ],
    });
  });

  it("omette scadenza, sede e contratto se mancano", async () => {
    rows = [job("a", { location: " ", mode: "" })];
    const { body } = await call();
    expect(Object.keys(body.annunci[0]).sort()).toEqual(["data", "societa", "titolo", "url"]);
  });

  it("esclude annunci scaduti, non pubblicati, chiusi, nascosti o senza data", async () => {
    rows = [
      job("visibile"),
      job("in-scadenza", { expiresAt: new Date("2099-01-01T00:00:00Z") }),
      job("scaduto", { expiresAt: new Date("2020-01-01T00:00:00Z") }),
      job("disattivato", { isActive: false }),
      job("chiuso", { status: "Chiuso" }),
      job("in-attesa", { status: "Pending" }),
      job("nascosto", { postToCareerPage: false }),
      job("senza-data", { postedAt: null }),
    ];
    const { body } = await call();
    expect(titles(body).sort()).toEqual(["Annuncio in-scadenza", "Annuncio visibile"]);
  });

  it("ordina dal più recente e applica il limite (predefinito 10, massimo 50)", async () => {
    rows = Array.from({ length: 60 }, (_, i) => job(String(i), { postedAt: new Date(Date.UTC(2026, 0, 1 + i)) }));
    expect(titles((await call()).body)).toHaveLength(10);
    expect(titles((await call("?limite=2")).body)).toEqual(["Annuncio 59", "Annuncio 58"]);
    expect(titles((await call("?limite=50")).body)).toHaveLength(50);
  });

  it("filtra per società senza distinguere maiuscole, prima di applicare il limite", async () => {
    rows = [
      job("recente", { company: "Altra Srl", postedAt: new Date("2026-03-01T00:00:00Z") }),
      job("cercato", { company: "Società Prova S.p.A. " }),
    ];
    const { body } = await call(`?societa=${encodeURIComponent("  SOCIETÀ prova s.P.a.")}&limite=1`);
    expect(titles(body)).toEqual(["Annuncio cercato"]);
  });

  it("richiede il nome intero e non interpreta caratteri jolly", async () => {
    rows = [job("a")];
    for (const value of ["Società Prova", "%", "Società_Prova S.p.A.", "Inesistente"]) {
      const { res, body } = await call(`?societa=${encodeURIComponent(value)}`);
      expect(res.status).toBe(200);
      expect(body).toEqual({ annunci: [] });
    }
  });

  it("usa per l'url lo stesso slug delle pagine pubbliche", async () => {
    rows = [
      job("a", { title: "Autista", location: "Roma", postedAt: new Date("2026-01-01T00:00:00Z") }),
      job("b", { title: "Autista", location: "Milano", postedAt: new Date("2026-02-01T00:00:00Z") }),
    ];
    const { body } = await call();
    expect(body.annunci.map((a: any) => a.url.split("/").pop())).toEqual(["autista-milano", "autista-roma"]);
  });

  it.each(["limite=0", "limite=51", "limite=-1", "limite=2.5", "limite=abc", "limite=", "societa=", "societa=%20", `societa=${"x".repeat(201)}`])(
    "risponde 400 a %s",
    async (query) => {
      findMany.mockClear();
      const { res, body } = await call(`?${query}`);
      expect(res.status).toBe(400);
      expect(body.error).toMatch(/^Parametro "(limite|societa)" non valido/);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(findMany).not.toHaveBeenCalled();
    },
  );

  it("risponde 500 senza dettagli tecnici se il database fallisce", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    findMany.mockRejectedValueOnce(new Error("password authentication failed for user postgres"));
    const { res, body } = await call();
    expect(res.status).toBe(500);
    expect(body).toEqual({ error: "Impossibile recuperare gli annunci al momento." });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("risponde 500 se gli slug non sono disponibili", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rows = [job("a")];
    const normal = findMany.getMockImplementation()!;
    findMany.mockImplementationOnce(normal).mockRejectedValueOnce(new Error("timeout"));
    expect((await call()).res.status).toBe(500);
  });
});

describe("toEmploymentType", () => {
  it("converte i tipi di contratto nei valori di employmentType", () => {
    expect(toEmploymentType("Full-time")).toBe("FULL_TIME");
    expect(toEmploymentType("Part-time")).toBe("PART_TIME");
    expect(toEmploymentType("Freelance")).toBe("CONTRACTOR");
    expect(toEmploymentType("")).toBeUndefined();
  });
});
