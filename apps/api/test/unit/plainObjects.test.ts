import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { own } from "../../src/lib/plainObjects";

// The parent every plain object shares (lib/plainObjects.ts).
describe("the parent every plain object shares", () => {
  it("takes nothing new, whichever way a write gets to it", () => {
    const rec = JSON.parse("{}");
    expect(() => {
      rec["__proto__"].status = "approved";
    }).toThrow(TypeError);
    expect(() => {
      rec["__proto__"].count++;
    }).toThrow(TypeError);
    expect(() => {
      rec["constructor"].prototype.extra = true;
    }).toThrow(TypeError);
    expect(Object.keys(Object.prototype)).toEqual([]);
    expect(rec.status).toBeUndefined();
  });

  it("is closed before anything else in the API loads", () => {
    const index = readFileSync(join(__dirname, "../../src/index.ts"), "utf8");
    expect(index.split(/\r?\n/)[0]).toBe('import "./lib/plainObjects";');
  });

  it("leaves ordinary objects as they were", () => {
    const o: Record<string, unknown> = {};
    o.status = 1;
    o.toString = () => "mine";
    expect(o.status).toBe(1);
    expect(String(o)).toBe("mine");
  });
});

describe("own", () => {
  it("finds what a record holds itself, and never what every object has", () => {
    const rec = { sam: { n: 1 } };
    expect(own(rec, "sam")).toBe(rec.sam);
    for (const name of ["nobody", "constructor", "__proto__", "toString"])
      expect(own(rec as Record<string, unknown>, name)).toBeUndefined();
    expect(own(undefined, "sam")).toBeUndefined();
    expect(own(null, "sam")).toBeUndefined();
  });
});
