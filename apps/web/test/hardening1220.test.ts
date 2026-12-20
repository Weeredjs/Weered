import { describe, expect, it } from "vitest";
import { detectWeeredEmbed } from "../components/chat/embeds";
import { sheetRows, XLSX_MAX_COLS, XLSX_MAX_ROWS } from "../lib/xlsxRead";

// Hardening pass 2026-12-20.
describe("a chat link can't break the page", () => {
  it("reads a link with a stray % without throwing", () => {
    expect(detectWeeredEmbed("https://x.y/crew/%")).toEqual({ kind: "crew", id: "%" });
    expect(detectWeeredEmbed("https://x.y/windrose/bounty/%E0%A4%A")?.kind).toBe("bounty");
    expect(detectWeeredEmbed("https://x.y/crew/abc%20d")).toEqual({ kind: "crew", id: "abc d" });
  });
});

describe("a spreadsheet can't freeze the tab", () => {
  it("stops at a far row or column", () => {
    const t0 = Date.now();
    const rows = sheetRows(
      '<sheetData><row r="1"><c r="A1"><v>1</v></c><c r="ZZZZZZZZ1"><v>2</v></c></row><row r="2000000000"><c r="A2000000000"><v>3</v></c></row></sheetData>',
      [],
    );
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(rows.length).toBeLessThanOrEqual(XLSX_MAX_ROWS);
    expect(rows[0][0]).toBe("1");
    expect(rows[0].length).toBeLessThanOrEqual(XLSX_MAX_COLS);
  });
});
