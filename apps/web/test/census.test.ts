import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ageOn,
  findHeader,
  matchColumns,
  parseCsv,
  readCoverage,
  readDate,
  readMembers,
  readProvince,
  summarize,
  toTemplateCsv,
  dateOrder,
} from "../lib/census";
import { readXlsx } from "../lib/xlsxRead";

// Reply All's census room (2026-12-04).
const TEMPLATE = readFileSync(
  join(__dirname, "../public/downloads/fathom-census-template.csv"),
  "utf8",
);

describe("Fathom's census template", () => {
  it("is Fathom's nine columns, and its examples and notes count nobody", () => {
    const rows = parseCsv(TEMPLATE);
    expect(rows[0]).toEqual([
      "First Name",
      "Last Name",
      "Date of Birth",
      "Sex",
      "Coverage",
      "Annual Salary",
      "Occupation",
      "Province",
      "Hire Date",
    ]);
    const h = findHeader(rows);
    const r = readMembers(rows, h, matchColumns(rows[h]), "2027-01-01");
    expect(r.members).toHaveLength(0);
  });

  it("reads a filled-in template and writes it back the same", () => {
    const csv =
      "First Name,Last Name,Date of Birth,Sex,Coverage,Annual Salary,Occupation,Province,Hire Date\r\n" +
      'Ann,"Smith, Jr",1980-06-30,F,Couple,"$65,000",Nurse,NS,2020-02-01\r\n' +
      "Bob,Jones,1990-01-01,M,Waived,50000,Driver,NB,2021-05-05\r\n";
    const rows = parseCsv(csv);
    const r = readMembers(rows, 0, matchColumns(rows[0]), "2027-01-01");
    expect(r.members[0]).toMatchObject({
      first: "Ann",
      last: "Smith, Jr",
      age: 46,
      coverage: "couple",
      salary: 65000,
      province: "NS",
    });
    expect(toTemplateCsv(r.members)).toBe(
      "First Name,Last Name,Date of Birth,Sex,Coverage,Annual Salary,Occupation,Province,Hire Date\r\n" +
        'Ann,"Smith, Jr",1980-06-30,F,Couple,65000,Nurse,NS,2020-02-01\r\n' +
        "Bob,Jones,1990-01-01,M,Waived,50000,Driver,NB,2021-05-05\r\n",
    );
  });
});

describe("someone else's file", () => {
  it("finds columns by their own names, under a title row", () => {
    const rows = parseCsv(
      "Acme census\n\nEmployee Name,Birthdate,Gender,Tier,Annual Earnings,Prov\nRoy, Pat,15/01/1960,F,EE+Family,45000,Nova Scotia\n",
    );
    const h = findHeader(rows);
    expect(h).toBe(2);
    const cols = matchColumns(rows[h]);
    expect(cols).toMatchObject({ name: 0, dob: 1, sex: 2, coverage: 3, salary: 4, province: 5 });
  });

  it("reads coverage words carriers and payroll use", () => {
    expect(readCoverage("EE + Spouse")).toBe("couple");
    expect(readCoverage("Employee + Child(ren)")).toBe("family");
    expect(readCoverage("EE")).toBe("single");
    expect(readCoverage("Declined")).toBe("waived");
    expect(readCoverage("Active")).toBeNull();
  });

  it("reads provinces by code or name", () => {
    expect(readProvince("N.S.")).toBe("NS");
    expect(readProvince("Prince Edward Island")).toBe("PE");
    expect(readProvince("PEI")).toBe("PE");
    expect(readProvince("Texas")).toBeNull();
  });

  it("tells day-first dates from month-first by the ones that can only go one way", () => {
    expect(dateOrder(["15/01/1960", "03/04/1980"])).toEqual({ order: "dmy", sure: true });
    expect(dateOrder(["01/15/1960", "03/04/1980"])).toEqual({ order: "mdy", sure: true });
    expect(dateOrder(["03/04/1980"])).toEqual({ order: "mdy", sure: false });
    expect(readDate("03/04/1980", "dmy")).toBe("1980-04-03");
    expect(readDate("17 Apr 1985")).toBe("1985-04-17");
    expect(readDate("Apr 17, 1985")).toBe("1985-04-17");
    expect(readDate("31154")).toBe("1985-04-17");
    expect(readDate("1985-02-30")).toBeNull();
    expect(ageOn("1985-04-17", "2027-04-16")).toBe(41);
    expect(ageOn("1985-04-17", "2027-04-17")).toBe(42);
  });
});

describe("the census in figures", () => {
  it("counts enrolled members, waivers and what needs fixing", () => {
    const rows = parseCsv(
      [
        "First Name,Last Name,Date of Birth,Sex,Coverage,Annual Salary,Province",
        "A,One,1960-01-01,F,Single,50000,NS",
        "B,Two,1990-01-01,M,Family,25,NS",
        "C,Three,,F,Couple,,QC",
        "D,Four,1995-01-01,M,Waived,40000,NS",
        "A,One,1960-01-01,F,Single,50000,NS",
      ].join("\n"),
    );
    const s = summarize(readMembers(rows, 0, matchColumns(rows[0]), "2027-01-01").members);
    // Waiving health and dental doesn't waive life or disability: their salary counts.
    expect(s).toMatchObject({ rows: 5, enrolled: 4, waived: 1, averageAge: 57, salaried: 4 });
    expect(s.coverage).toMatchObject({ single: 2, couple: 1, family: 1, waived: 1 });
    expect(s.bands.find((b) => b.label === "65 and over")?.n).toBe(2);
    const flags = s.flags.join(" | ");
    expect(flags).toContain("1 member has no birth date");
    expect(flags).toContain("1 salary looks hourly");
    expect(flags).toContain("2 members are 65 or over");
    expect(flags).toContain("1 member is in Quebec");
    expect(flags).toContain("1 person appears more than once");
  });
});

describe("an .xlsx payroll export", () => {
  it("reads the first sheet, shared strings and Excel dates", async () => {
    const buf = readFileSync(join(__dirname, "fixtures/census-export.xlsx"));
    const rows = await readXlsx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const h = findHeader(rows);
    expect(rows[h][0]).toBe("Employee Name");
    const r = readMembers(rows, h, matchColumns(rows[h]), "2027-01-01");
    expect(r.members.map((m) => [m.first, m.last, m.dob, m.coverage, m.province])).toEqual([
      ["Jane", "Doe", "1985-04-17", "family", "NS"],
      ["Sam", "Lee", "1992-11-02", "single", "NS"],
      ["Pat", "Roy", "1960-01-15", "waived", "NB"],
    ]);
    expect(r.members[0].occupation).toBe("Manager & Lead");
    expect(r.members[1].salary).toBe(58000.5);
  });
});
