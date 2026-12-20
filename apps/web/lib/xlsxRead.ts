// A small .xlsx reader for the census room (lib/census.ts), so a payroll
// export can be dropped in as it is. An .xlsx is a zip of XML: this reads the
// zip's central directory, inflates the parts it needs with the platform's
// DecompressionStream, and pulls the first sheet's cells as text. No library,
// nothing leaves the browser. Dates come back as Excel serial numbers, which
// lib/census.ts readDate understands.

type Entry = { name: string; method: number; size: number; offset: number };

function entries(buf: Uint8Array): Entry[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // The end-of-central-directory record sits in the last 64 KB.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out: Entry[] = [];
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const offset = dv.getUint32(p + 42, true);
    out.push({ name: dec.decode(buf.subarray(p + 46, p + 46 + nameLen)), method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

// A file that names a cell far down or far across, or a part that unpacks to
// gigabytes, froze every tab it was shown in (hardening 2026-12-20). Past
// these, the reader stops: no real census or sheet comes near them.
export const XLSX_MAX_ROWS = 50_000;
export const XLSX_MAX_COLS = 300;
const XLSX_MAX_PART = 64 * 1024 * 1024;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(ds).getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > XLSX_MAX_PART) {
      await reader.cancel().catch(() => {});
      throw new Error("sheet too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function readEntry(buf: Uint8Array, e: Entry): Promise<string> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const h = e.offset;
  if (dv.getUint32(h, true) !== 0x04034b50) throw new Error("bad zip entry");
  const start = h + 30 + dv.getUint16(h + 26, true) + dv.getUint16(h + 28, true);
  const raw = buf.subarray(start, start + e.size);
  if (e.method === 0 && raw.length > XLSX_MAX_PART) throw new Error("sheet too large");
  const bytes = e.method === 0 ? raw : await inflate(raw);
  return new TextDecoder().decode(bytes);
}

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, "&");

/** Shared strings: each <si> joined from its <t> runs. */
export function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const si of xml.match(/<si>[\s\S]*?<\/si>/g) || []) {
    const ts = si.match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) || [];
    out.push(unescapeXml(ts.map((t) => t.replace(/^<t[^>]*>|<\/t>$/g, "")).join("")));
  }
  return out;
}

const colIndex = (ref: string) => {
  const letters = (ref.match(/^[A-Z]+/) || ["A"])[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** A sheet's cells as rows of text. */
export function sheetRows(xml: string, strings: string[]): string[][] {
  const rows: string[][] = [];
  for (const rowXml of xml.match(/<row[\s>][\s\S]*?<\/row>/g) || []) {
    const rAttr = rowXml.match(/^<row[^>]*\sr="(\d+)"/);
    const rIdx = rAttr ? Number(rAttr[1]) - 1 : rows.length;
    const row: string[] = [];
    for (const c of rowXml.match(/<c[\s>][\s\S]*?(?:<\/c>|\/>)/g) || []) {
      const ref = (c.match(/\sr="([A-Z]+)\d+"/) || [])[1] || "";
      const t = (c.match(/\st="(\w+)"/) || [])[1] || "";
      let v = "";
      if (t === "inlineStr") {
        const ts = c.match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) || [];
        v = unescapeXml(ts.map((x) => x.replace(/^<t[^>]*>|<\/t>$/g, "")).join(""));
      } else {
        const raw = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        if (raw != null) v = t === "s" ? (strings[Number(raw)] ?? "") : unescapeXml(raw);
      }
      const ci = ref ? colIndex(ref) : row.length;
      if (ci >= XLSX_MAX_COLS) continue;
      while (row.length < ci) row.push("");
      row[ci] = v;
    }
    if (rIdx >= XLSX_MAX_ROWS) break;
    while (rows.length < rIdx) rows.push([]);
    rows[rIdx] = row;
  }
  return rows;
}

/** The first sheet's path inside the zip, from the workbook and its relations. */
function firstSheetPath(workbook: string, rels: string): string {
  const rid = (workbook.match(/<sheet\s[^>]*r:id="([^"]+)"/) || [])[1];
  if (rid) {
    for (const rel of rels.match(/<Relationship\s[^>]*>/g) || []) {
      if (rel.includes(`Id="${rid}"`)) {
        const target = (rel.match(/Target="([^"]+)"/) || [])[1] || "";
        return target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
      }
    }
  }
  return "xl/worksheets/sheet1.xml";
}

/** Read an .xlsx file's first sheet as rows of text. */
export async function readXlsx(data: ArrayBuffer): Promise<string[][]> {
  const buf = new Uint8Array(data);
  const list = entries(buf);
  const find = (name: string) => list.find((e) => e.name === name);
  const get = async (name: string) => {
    const e = find(name);
    return e ? readEntry(buf, e) : "";
  };
  const strings = sharedStrings(await get("xl/sharedStrings.xml"));
  const path = firstSheetPath(
    await get("xl/workbook.xml"),
    await get("xl/_rels/workbook.xml.rels"),
  );
  const sheet = await get(path);
  if (!sheet) throw new Error("no sheet");
  return sheetRows(sheet, strings);
}
