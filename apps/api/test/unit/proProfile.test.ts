import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, beforeAll } from "vitest";

// A member's professional profile on Reply All (2026-12-05).
const FILE = path.join(os.tmpdir(), `pro-profiles-${process.pid}.json`);
beforeAll(() => {
  process.env.PRO_PROFILES_FILE = FILE;
  try {
    fs.unlinkSync(FILE);
  } catch {}
});

import { ProProfileError, plain, proOf, savePro, tags, webAddress } from "../../src/lib/proProfile";

describe("a professional profile", () => {
  it("is empty until the member writes it", () => {
    const p = proOf("nobody");
    expect(p.about).toBe("");
    expect(p.company.lines).toEqual([]);
  });

  it("keeps only the fields sent, cleaned and capped", () => {
    savePro("u1", {
      about: "Group benefits <b>broker</b>\r\n\r\n\r\n\r\nin Halifax",
      location: "  Halifax,   NS ",
    });
    let p = proOf("u1");
    expect(p.about).toBe("Group benefits bbroker/b\n\nin Halifax");
    expect(p.location).toBe("Halifax, NS");
    savePro("u1", {
      specialties: ["Group benefits", "group benefits", " ASO ", ""],
      company: { size: "11-50" },
    });
    p = proOf("u1");
    expect(p.location).toBe("Halifax, NS");
    expect(p.specialties).toEqual(["Group benefits", "ASO"]);
    expect(p.company.size).toBe("11-50");
    savePro("u1", { company: { size: "huge" } });
    expect(proOf("u1").company.size).toBe("");
  });

  // The hover card's line of bio (2026-12-06): one line, 140 at most.
  it("keeps a short bio on one line", () => {
    savePro("u3", { bio: "Benefits <b>pro</b>\nin Halifax " + "x".repeat(200) });
    const b = proOf("u3").bio;
    expect(b.length).toBeLessThanOrEqual(140);
    expect(b).not.toMatch(/[<>\n]/);
    expect(savePro("u3", { designations: "CEBS, CHS, cebs" }).designations).toEqual([
      "CEBS",
      "CHS",
    ]);
  });

  it("takes web addresses as https, and refuses what isn't one", () => {
    expect(webAddress("example.ca")).toBe("https://example.ca/");
    expect(webAddress("http://firm.com/about")).toBe("https://firm.com/about");
    expect(webAddress("")).toBe("");
    expect(webAddress("javascript:alert(1)")).toBeNull();
    expect(webAddress("https://user:pw@firm.com")).toBeNull();
    expect(() => savePro("u2", { website: "not a site" })).toThrow(ProProfileError);
  });

  it("caps lists and lines", () => {
    expect(tags("a,b,c,d", 2, 10)).toEqual(["a", "b"]);
    expect(plain("x".repeat(100), 10)).toHaveLength(10);
  });
});
