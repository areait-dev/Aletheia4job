import { describe, expect, it, vi, beforeEach } from "vitest";

const upload = vi.fn();
const getAuthContext = vi.fn();
vi.mock("@/utils/supabase/service", () => ({
  createServiceClient: () => ({ storage: { from: () => ({ upload }) } }),
}));
vi.mock("@/utils/db", () => ({ dbUnscoped: { job: { findUnique: vi.fn().mockResolvedValue({ organizationId: "org-1" }) } } }));
vi.mock("@/utils/authz", () => ({ getAuthContext: () => getAuthContext() }));

import { POST } from "@/app/api/upload-cv/route";

function req(ip: string, name = "cv.pdf") {
  const fd = new FormData();
  fd.append("file", new File([new Uint8Array(10)], name));
  fd.append("bucket", "candidates");
  fd.append("jobId", "job-1");
  return new Request("http://localhost/api/upload-cv", { method: "POST", body: fd, headers: { "x-forwarded-for": ip } });
}

async function statuses(n: number, make: () => Request) {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((await POST(make())).status);
  return out;
}

describe("limite ai caricamenti senza sessione", () => {
  beforeEach(() => {
    upload.mockReset();
    upload.mockResolvedValue({ data: { path: "org-1/x.pdf" }, error: null });
    getAuthContext.mockReset();
    getAuthContext.mockResolvedValue(null);
  });

  it("20 caricamenti passano, il 21° riceve 429 e non arriva allo Storage", async () => {
    expect(await statuses(20, () => req("203.0.113.1"))).toEqual(Array(20).fill(200));
    const res = await POST(req("203.0.113.1"));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/troppi caricamenti/i);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(upload).toHaveBeenCalledTimes(20);
  });

  it("il limite è per IP e contano anche i tentativi rifiutati", async () => {
    expect(await statuses(20, () => req("203.0.113.2", "cv.exe"))).toEqual(Array(20).fill(400));
    expect((await POST(req("203.0.113.2"))).status).toBe(429);
    expect((await POST(req("203.0.113.3"))).status).toBe(200);
  });

  it("sessione assente come errore: il limite vale comunque", async () => {
    getAuthContext.mockRejectedValue(new Error("no session"));
    expect((await statuses(21, () => req("203.0.113.4"))).at(-1)).toBe(429);
  });

  it("utente loggato: nessun limite", async () => {
    getAuthContext.mockResolvedValue({ organizationId: "org-1" });
    expect(await statuses(30, () => req("203.0.113.5"))).toEqual(Array(30).fill(200));
  });
});
