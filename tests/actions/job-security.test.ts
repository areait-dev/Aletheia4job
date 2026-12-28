import { describe, expect, it } from "vitest";
import { serializeJsonLd } from "@/utils/jsonLd";

describe("dati strutturati dell'annuncio", () => {
  it("un testo con </script> non chiude il tag e resta invariato", () => {
    const data = { description: "</script><script>alert(1)</script>" };
    const out = serializeJsonLd(data);
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual(data);
  });
});
