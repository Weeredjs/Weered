import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isBuiltInName, own, table } from "../../src/lib/plainObjects";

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

// Our own tables, looked up by a name somebody sent.
describe("table", () => {
  const T: Record<string, string> = table({ a: "A", b: "B" });
  it("answers to what it holds and to nothing else", () => {
    expect(T.a).toBe("A");
    expect(Object.keys(T)).toEqual(["a", "b"]);
    expect(JSON.stringify(T)).toBe('{"a":"A","b":"B"}');
    for (const name of ["constructor", "__proto__", "toString", "c"]) {
      expect(T[name]).toBeUndefined();
      expect(name in T).toBe(false);
    }
  });

  it("holds for the tables people's words reach", async () => {
    const { cleanSettings, defaultSettings } = await import("../../src/lib/officeBooking");
    const { gameNews } = await import("../../src/lib/gameNews");
    const set = cleanSettings({ tz: "America/Regina" }, defaultSettings());
    expect(set.tz).toBe("America/Regina");
    expect(cleanSettings({ tz: "constructor" }, set).tz).toBe("America/Regina");
    expect(await gameNews("constructor")).toBeNull();
  });
});

describe("names nobody gets", () => {
  it("knows the ones every object answers to", () => {
    for (const name of ["constructor", "__proto__", "valueOf"])
      expect(isBuiltInName(name)).toBe(true);
    for (const name of ["construction", "proto", "sam", "gta6"])
      expect(isBuiltInName(name)).toBe(false);
  });

  it("keeps them from lobbies and from people", async () => {
    const { isNameReserved } = await import("../../src/lib/lobbyAuth");
    expect(await isNameReserved("constructor", "LOBBY")).toBe(true);
    expect(await isNameReserved("__proto__", "USERNAME")).toBe(true);
  });
});
