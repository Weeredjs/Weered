import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

// Square corners made a purple box of the frame behind James's round picture
// (2026-12-25), and of the colour behind every picture in chat, DMs and the
// friends list. Things drawn as a circle stay circles under every look; the
// Corners rules (98-nebula-structure.css) know one by "50%" or by its class.
const web = join(__dirname, "..");
const read = (p: string) => readFileSync(join(web, p), "utf8").replace(/\r\n/g, "\n");
const bare = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const structure = bare(read("app/styles/98-nebula-structure.css"))
  .replace(/\s+/g, " ")
  .replace(/:not\( /g, ":not(");

/** Circles that may go square with the rest, and why. */
const FINE = [
  ".fam-rail-icon", // a tile that rounds and squares by itself
  ".weered-find-lens", // the search button
];

describe("circles stay round under every look", () => {
  it("the round list names every circle a stylesheet draws", () => {
    const list =
      structure.match(/:not\(#rnd\)\s*:is\(([^{]*)\)\s*\{\s*border-radius: 50%/)?.[1] || "";
    expect(list).toContain(".weered-spinner");
    const missing: string[] = [];
    for (const f of readdirSync(join(web, "app/styles"))) {
      if (!f.endsWith(".css") || f.startsWith("98-") || f.startsWith("60-")) continue;
      for (const [, sel, body] of bare(read(`app/styles/${f}`)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!/border-radius:\s*50%(?!\s*!important)/.test(body)) continue;
        // Soft glows behind a panel, and drawings that aren't on the page's
        // own layer, aren't read as circles.
        if (/::(before|after)|\.nb-|\bsvg\b|\.wg-theme-art/.test(sel)) continue;
        const cls = sel.trim().split(/\s+/).slice(-2).join(" ");
        const name = cls.match(/\.[\w-]+(?:\.[\w-]+)*(?: i)?$/)?.[0] || cls;
        if (!list.includes(name) && !FINE.includes(name)) missing.push(`${f}: ${name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("the frame's ring stays round with the picture it sits behind", () => {
    expect(structure).toMatch(
      /:not\(#rnd\)\s+\.weered-usercorner\s+button\[aria-label="Open profile"\]\s+> div::before/,
    );
  });

  it("the Corners rules know a circle however the page writes it", () => {
    const rules = structure.match(/:not\(\[style\*="border-radius: 50%"\][^)]*\)/g) || [];
    expect(rules).toHaveLength(3);
    for (const r of rules) expect(r).toContain('[style*="border-radius:50%"]');
  });

  it("the colour behind a picture is a circle, not a 999 pill", () => {
    const files = execFileSync("git", ["ls-files", "components", "app"], { cwd: web })
      .toString()
      .split("\n")
      .filter((f) => f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(100);
    const pills = files.flatMap((f) =>
      [...read(f).matchAll(/\{[^{}]*borderRadius: "?999(?:px)?"?[^{}]*\}/g)]
        .filter((m) => /avatarFill\(|avatarColor/.test(m[0]))
        .map((m) => `${f}: ${m[0].replace(/\s+/g, " ").slice(0, 90)}`),
    );
    expect(pills).toEqual([]);
  });
});
