// Convert an HTML fragment to plain text. The order here is deliberate — it fixes real bugs
// and satisfies CodeQL's double-escaping / incomplete-sanitization queries:
//   1. Strip tags FIRST, looped until the string stops changing, so a tag reconstructed by
//      removing an inner one (e.g. "<scr<script>ipt>") can't survive a single pass.
//   2. THEN decode entities, decoding "&amp;" LAST — decoding it earlier double-unescapes,
//      turning "&amp;lt;" into "<" instead of leaving the literal text "&lt;".

export function stripTags(html: string): string {
  let prev: string;
  let out = html;
  do {
    prev = out;
    out = stripTagsOnce(out);
  } while (out !== prev);
  return out;
}

// One pass, as a scan instead of a regex: the old /<(script|style)[\s\S]*?<\/\1>/ rescanned
// to the end of the input from every unclosed "<script", which is quadratic on hostile feeds.
// Each tag, and each whole <script>/<style> block, becomes a single space.
function stripTagsOnce(html: string): string {
  const low = html.toLowerCase();
  const unclosed = new Set<string>(); // a closer missing once is missing for the rest
  let out = "";
  let i = 0;
  for (;;) {
    const lt = html.indexOf("<", i);
    if (lt < 0) return out + html.slice(i);
    out += html.slice(i, lt);
    let end = -1;
    for (const tag of ["script", "style"]) {
      if (end >= 0 || unclosed.has(tag) || !low.startsWith(`<${tag}`, lt)) continue;
      const close = low.indexOf(`</${tag}>`, lt);
      if (close < 0) unclosed.add(tag);
      else end = close + tag.length + 3;
    }
    if (end < 0) {
      const gt = html.indexOf(">", lt + 1);
      if (gt < 0) return out + html.slice(lt);
      end = gt + 1;
    }
    out += " ";
    i = end;
  }
}

// A number past the last letter there is ("&#99999999;") would throw, and take
// the rest of the page or feed it came in with it.
const letter = (n: number) => (n <= 0x10ffff ? String.fromCodePoint(n) : "");

export function decodeEntities(s: string): string {
  return s
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&nbsp;", " ")
    .replaceAll(/&#x([0-9a-fA-F]+);/g, (_, h) => letter(Number.parseInt(h, 16)))
    .replaceAll(/&#(\d+);/g, (_, n) => letter(Number(n)))
    .replaceAll("&amp;", "&"); // must be last
}

export function htmlToText(html: string): string {
  return decodeEntities(stripTags(html)).replaceAll(/\s+/g, " ").trim();
}
