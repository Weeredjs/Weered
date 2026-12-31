import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Hardening pass 2026-12-08. Reply All keeps several small stores as JSON
// files (calendar, claims, rosters, affiliations, floor tenants): readX()
// gives a copy, writeX(copy) puts the whole file back. An `await` between the
// two lets another request write in the gap, and the stale copy then erases
// its change. The calendar's five-minute reminder job erased any booking,
// cancel or RSVP made while it looked floors up; the billing check could
// erase a floor bought while Stripe answered; a claim link could be spent
// twice.
//
// The rule: do the waiting first, then read, change and write with nothing
// awaited in between. This fails on any function that reads a store, awaits,
// then writes the same store.

const SRC = join(__dirname, "../../src");
const walk = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : /\.ts$/.test(e.name) ? [join(d, e.name)] : [],
  );
const BOUNDARY =
  /^\s*(app\.(get|post|patch|put|delete)\(|export (async )?function|(async )?function |const \w+ = async)/;

function gaps(text: string): string[] {
  const lines = text.split(/\r?\n/); // a Windows checkout has \r, which hid comments from the strip below
  const out: string[] = [];
  lines.forEach((line, i) => {
    const m = /\bread([A-Z]\w*)\(/.exec(line);
    if (!m || /export function/.test(line)) return;
    const read = new RegExp(`\\bread${m[1]}\\(`);
    const write = new RegExp(`\\bwrite${m[1]}\\(`);
    const awaits: number[] = [];
    for (let j = i + 1; j < Math.min(lines.length, i + 120); j++) {
      const code = lines[j].replace(/\/\/.*$/, "");
      if (/^\s*\*/.test(lines[j])) continue;
      if (read.test(code) || BOUNDARY.test(code)) return;
      if (write.test(code)) {
        if (awaits.length)
          out.push(`line ${i + 1}: read${m[1]} … await at ${awaits.join(",")} … write at ${j + 1}`);
        return;
      }
      if (/\bawait\b/.test(code)) awaits.push(j + 1);
    }
  });
  return out;
}

describe("a JSON store is never written from a copy taken before an await", () => {
  it("holds across the API", () => {
    const found = walk(SRC).flatMap((f) =>
      gaps(readFileSync(f, "utf8")).map((g) => `${relative(SRC, f)} ${g}`),
    );
    expect(found).toEqual([]);
  });

  it("catches the old reminder shape", () => {
    const old = [
      "const remind = async () => {",
      "  const c = readCal();",
      "  const f = await floorOf(id);",
      "  writeCal(c);",
      "};",
    ].join("\n");
    expect(gaps(old)).toHaveLength(1);
  });

  it("passes the fixed shape: wait first, then read, change, write", () => {
    const fixed = [
      "const remind = async () => {",
      "  const f = await floorOf(id); // no await after this",
      "  const c = readCal();",
      "  writeCal(c);",
      "};",
    ].join("\n");
    expect(gaps(fixed)).toEqual([]);
  });
});

// Hardening pass 2026-12-11: the stores hold names, emails, bookings and who
// owns which floor, and were readable by every account on the server. A store
// is written owner-only (written through a temp file and renamed, so a mode set
// once by hand would not last).
describe("JSON stores are written owner-only", () => {
  it("passes mode 0o600 wherever JSON is written to a file", () => {
    const bad: string[] = [];
    for (const f of walk(SRC)) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (
            /writeFileSync\(/.test(line) &&
            /JSON\.stringify/.test(line) &&
            !/mode:\s*0o600/.test(line)
          )
            bad.push(`${relative(SRC, f)}:${i + 1}`);
        });
    }
    expect(bad).toEqual([]);
  });
});
