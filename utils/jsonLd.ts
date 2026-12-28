// JSON da inserire dentro <script type="application/ld+json">. JSON.stringify non
// tocca "<": un testo con "</script>" chiuderebbe il tag e il resto diventerebbe HTML.
// "\\u003c" è lo stesso carattere per chi legge il JSON.
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
