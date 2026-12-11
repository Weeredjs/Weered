import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listLimit } from "../../src/lib/listLimit";

describe("listLimit", () => {
  it("is a whole number from 1 to the cap, else the default", () => {
    expect(listLimit(undefined, 25, 50)).toBe(25);
    expect(listLimit("", 25, 50)).toBe(25);
    expect(listLimit("abc", 25, 50)).toBe(25);
    expect(listLimit("0", 25, 50)).toBe(25);
    expect(listLimit("-100000", 25, 50)).toBe(25);
    expect(listLimit("7.9", 25, 50)).toBe(7);
    expect(listLimit("500", 25, 50)).toBe(50);
    expect(listLimit("Infinity", 25, 50)).toBe(25);
  });
});

// A query's limit capped only from above lets a negative one through, and
// Prisma reads a negative take as "the last N rows" (hardening 2026-12-11).
describe("no route caps a limit from above only", () => {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".ts")) files.push(p);
    }
  };
  walk(join(__dirname, "../../src"));

  it("uses listLimit or a lower bound wherever a ?limit is clamped", () => {
    const bad: string[] = [];
    for (const f of files) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (!/Math\.min\(/.test(line) || !/\blimit\b/i.test(line)) return;
          if (!/query|\bq\.limit/.test(line)) return;
          if (/Math\.max\(|listLimit\(/.test(line)) return;
          bad.push(`${f}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(bad).toEqual([]);
  });
});
