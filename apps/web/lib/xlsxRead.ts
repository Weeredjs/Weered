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

type Tag = {
  name: string;
  attrs: string;
  opens: boolean;
  closes: boolean;
  at: number;
  end: number;
};

/**
 * Every tag in the part, in order, in one pass over it. The patterns this
 * replaced looked for a closing tag from every opening one, so a sheet of
 * unclosed rows froze the tab of everyone it was shown to, and a cell or row
 * closed inside its own tag (<c r="B3"/>) swallowed the one after it: every
 * filled-down formula read as blank (hardening 2026-12-22).
 */
function* tags(xml: string): Generator<Tag> {
  let i = 0;
  for (;;) {
    const at = xml.indexOf("<", i);
    if (at < 0) return;
    if (xml.startsWith("<!--", at)) {
      const over = xml.indexOf("-->", at + 4);
      if (over < 0) return;
      i = over + 3;
      continue;
    }
    const gt = xml.indexOf(">", at + 1);
    if (gt < 0) return;
    i = gt + 1;
    const end = xml.charCodeAt(at + 1) === 47; // </name>
    const own = !end && xml.charCodeAt(gt - 1) === 47; // <name/>
    const from = at + (end ? 2 : 1);
    const to = own ? gt - 1 : gt;
    let n = from;
    while (n < to && xml.charCodeAt(n) > 32) n++;
    const full = xml.slice(from, n);
    yield {
      // Some exporters write <x:row>.
      name: full.slice(full.indexOf(":") + 1),
      attrs: xml.slice(n, to),
      opens: !end,
      closes: end || own,
      at,
      end: gt + 1,
    };
  }
}

const attr = (attrs: string, name: string): string =>
  (attrs.match(new RegExp(`\\s${name}=["']([^"']*)["']`)) || [])[1] || "";

/** Shared strings: each <si> joined from its <t> runs. */
export function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  let cur: string | null = null;
  let from = -1; // where the open <t>'s text starts
  let phonetic = false; // <rPh> is a reading aid beside the text, not the text
  for (const g of tags(xml)) {
    if (g.name === "si") {
      if (g.opens) cur = "";
      if (g.closes && cur !== null) {
        out.push(unescapeXml(cur));
        cur = null;
      }
    } else if (g.name === "rPh") phonetic = g.opens && !g.closes;
    else if (g.name === "t") {
      if (g.opens) from = g.closes ? -1 : g.end;
      else if (from >= 0) {
        if (cur !== null && !phonetic) cur += xml.slice(from, g.at);
        from = -1;
      }
    }
  }
  return out;
}

const colIndex = (ref: string) => {
  const letters = (ref.match(/^[A-Z]{1,4}/) || ["A"])[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** A sheet's cells as rows of text. */
export function sheetRows(xml: string, strings: string[]): string[][] {
  const rows: string[][] = [];
  let row: string[] | null = null;
  let rIdx = 0;
  let cell: { ref: string; type: string; text: string } | null = null;
  let from = -1; // where the open <v> or <t>'s text starts
  const endCell = () => {
    if (!row || !cell) return;
    const { ref, type, text } = cell;
    cell = null;
    const ci = /^[A-Z]/.test(ref) ? colIndex(ref) : row.length;
    if (ci >= XLSX_MAX_COLS) return;
    while (row.length < ci) row.push("");
    row[ci] = type === "s" ? (text ? (strings[Number(text)] ?? "") : "") : unescapeXml(text);
  };
  const endRow = () => {
    endCell();
    if (!row) return;
    while (rows.length < rIdx) rows.push([]);
    rows[rIdx] = row;
    row = null;
  };
  for (const g of tags(xml)) {
    if (g.name === "row") {
      if (g.opens) {
        endRow();
        const r = Number(attr(g.attrs, "r"));
        rIdx = Number.isInteger(r) && r > 0 ? r - 1 : rows.length;
        if (rIdx >= XLSX_MAX_ROWS) break;
        row = [];
      }
      if (g.closes) endRow();
    } else if (g.name === "c") {
      if (g.opens) {
        endCell();
        cell = { ref: attr(g.attrs, "r"), type: attr(g.attrs, "t"), text: "" };
        from = -1;
      }
      if (g.closes) endCell();
    } else if (g.name === "v" || g.name === "t") {
      if (g.opens) from = g.closes ? -1 : g.end;
      else if (from >= 0) {
        if (cell && (g.name === "t") === (cell.type === "inlineStr"))
          cell.text += xml.slice(from, g.at);
        from = -1;
      }
    }
  }
  endRow();
  return rows;
}

/** The first sheet's path inside the zip, from the workbook and its relations. */
function firstSheetPath(workbook: string, rels: string): string {
  let rid = "";
  for (const g of tags(workbook))
    if (g.name === "sheet" && g.opens && (rid = attr(g.attrs, "r:id"))) break;
  if (rid) {
    for (const g of tags(rels)) {
      if (g.name !== "Relationship" || attr(g.attrs, "Id") !== rid) continue;
      const target = attr(g.attrs, "Target");
      return target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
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
