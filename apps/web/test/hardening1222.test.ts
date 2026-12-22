import { describe, expect, it } from "vitest";
import { sharedStrings, sheetRows } from "../lib/xlsxRead";

// A spreadsheet reader that reads what Excel writes, and doesn't stop the tab.
describe("reading a sheet (hardening 2026-12-22)", () => {
  it("reads filled-down formulas, and cells and rows closed in their own tag", () => {
    const xml =
      `<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>` +
      `<row r="2"><c r="A2"><f t="shared" ref="A2:A4" si="0">B2+1</f><v>40</v></c><c r="B2"><v>40000</v></c></row>` +
      `<row r="3"><c r="A3"><f t="shared" si="0"/><v>41</v></c><c r="B3"><v>41000</v></c></row>` +
      `<row r="4"><c r="A4"><f t="shared" si="0"/><v>42</v></c><c r="B4" s="1"/></row>` +
      `<row r="5"/><row r="6"><c r="A6" t="inlineStr"><is><t>Smith &amp; Co</t></is></c><c r="C6"><v>7</v></c></row></sheetData>`;
    expect(sheetRows(xml, ["age", "salary"])).toEqual([
      ["age", "salary"],
      ["40", "40000"],
      ["41", "41000"],
      ["42", ""],
      [],
      ["Smith & Co", "", "7"],
    ]);
  });

  it("counts every shared string, however its tag is written", () => {
    expect(
      sharedStrings(
        `<sst><si xml:space="preserve"><t>a</t></si><si/><si><r><t>b</t></r><r><t xml:space="preserve"> c</t></r></si>` +
          `<si><t>d</t><rPh sb="0" eb="1"><t>reading</t></rPh></si></sst>`,
      ),
    ).toEqual(["a", "", "b c", "d"]);
  });

  it("goes over a broken sheet once", () => {
    for (const piece of ["<row>", "<c ", "<si>", "<row><c><v>", "<", "<!--"]) {
      const xml = piece.repeat(200_000);
      const t0 = performance.now();
      sheetRows(xml, []);
      sharedStrings(xml);
      expect(performance.now() - t0).toBeLessThan(3000);
    }
  });
});
