// Reply All's census room (2026-12-04; James: "Have a template to download and
// then an upload. Or they can use their own."). Reads a census in the browser:
// Fathom's own template (public/downloads/fathom-census-template.csv, a copy of
// Fathom's /api/quote/template, the source of truth) or any payroll export,
// matching its columns by header. Nothing here sends anything anywhere. No
// pricing: estimates live in Fathom (Fathom Build 12-04: no public prices).

export type Field =
  | "first"
  | "last"
  | "name"
  | "dob"
  | "age"
  | "sex"
  | "coverage"
  | "salary"
  | "occupation"
  | "province"
  | "hire"
  | "klass";

export const FIELDS: { id: Field; label: string }[] = [
  { id: "first", label: "First name" },
  { id: "last", label: "Last name" },
  { id: "name", label: "Full name" },
  { id: "dob", label: "Date of birth" },
  { id: "age", label: "Age" },
  { id: "sex", label: "Sex" },
  { id: "coverage", label: "Coverage" },
  { id: "salary", label: "Annual salary" },
  { id: "occupation", label: "Occupation" },
  { id: "province", label: "Province" },
  { id: "hire", label: "Hire date" },
  { id: "klass", label: "Class" },
];

// Header words for each field, compared after lower-casing and dropping
// everything but letters and digits ("Date of Birth" → "dateofbirth").
const SYNONYMS: Record<Field, string[]> = {
  first: ["firstname", "first", "givenname", "fname", "employeefirstname"],
  last: ["lastname", "last", "surname", "familyname", "lname", "employeelastname"],
  name: ["name", "fullname", "employeename", "employee", "member", "membername"],
  dob: ["dateofbirth", "birthdate", "dob", "birthday", "datebirth", "bdate"],
  age: ["age", "currentage"],
  sex: ["sex", "gender", "mf"],
  coverage: [
    "coverage",
    "coveragetier",
    "tier",
    "dependentstatus",
    "familystatus",
    "healthcoverage",
    "dentalcoverage",
    "coveragetype",
    "status",
    "dependents",
  ],
  salary: [
    "annualsalary",
    "salary",
    "annualearnings",
    "earnings",
    "annualincome",
    "income",
    "annualpay",
    "basesalary",
    "wage",
    "wages",
    "pay",
    "compensation",
  ],
  occupation: ["occupation", "jobtitle", "title", "position", "role", "job"],
  province: [
    "province",
    "prov",
    "provinceofemployment",
    "workprovince",
    "residence",
    "state",
    "location",
  ],
  hire: ["hiredate", "dateofhire", "startdate", "doh", "employmentdate", "servicedate"],
  klass: ["class", "benefitclass", "division", "category", "group", "employeeclass"],
};

const squash = (s: string) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Which column each field is in, from the header row (-1 when not found). */
export function matchColumns(header: string[]): Record<Field, number> {
  const out = {} as Record<Field, number>;
  const keys = header.map(squash);
  const taken = new Set<number>();
  for (const f of FIELDS.map((x) => x.id)) {
    let at = -1;
    // An exact word first, then a header that starts with one ("salary2026").
    for (const syn of SYNONYMS[f]) {
      const i = keys.findIndex((k, j) => !taken.has(j) && k === syn);
      if (i >= 0) {
        at = i;
        break;
      }
    }
    if (at < 0)
      for (const syn of SYNONYMS[f]) {
        if (syn.length < 4) continue;
        const i = keys.findIndex((k, j) => !taken.has(j) && k.startsWith(syn));
        if (i >= 0) {
          at = i;
          break;
        }
      }
    out[f] = at;
    if (at >= 0) taken.add(at);
  }
  // A full-name column only matters when there are no first/last columns.
  if (out.first >= 0 && out.name >= 0 && out.name !== out.first) {
    taken.delete(out.name);
    out.name = -1;
  }
  return out;
}

/** RFC 4180-ish CSV: quoted fields, doubled quotes, commas or tabs, CR/LF. */
export function parseCsv(text: string): string[][] {
  const src = String(text || "").replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] || "";
  const sep =
    (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length
      ? "\t"
      : (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length
        ? ";"
        : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") q = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** The header row: the first of the top ten rows that names two or more fields. */
export function findHeader(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const m = matchColumns(rows[i] || []);
    if (Object.values(m).filter((v) => v >= 0).length >= 2) return i;
  }
  return 0;
}

export type Coverage = "single" | "couple" | "family" | "waived";

export function readCoverage(raw: string): Coverage | null {
  const s = String(raw || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;
  if (/waiv|declin|opt(ed)? ?out|^none$|^no$|^w$|refus|not enrolled/.test(s)) return "waived";
  if (/famil|child|kids|dependants|dependents|parent|^f$|ee ?\+ ?(ch|fam|dep)|\+ ?2|^ef$/.test(s))
    return "family";
  if (/couple|spouse|partner|^c$|^es$|ee ?\+ ?(1|sp)|\+ ?1|two/.test(s)) return "couple";
  if (/single|employee|^ee$|^emp$|^s$|individual|^1$|self|member only/.test(s)) return "single";
  return null;
}

export function readSex(raw: string): "F" | "M" | "X" | null {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (/^(f|female|woman|w)$/.test(s)) return "F";
  if (/^(m|male|man)$/.test(s)) return "M";
  if (/^(x|nonbinary|non-binary|other|u|unspecified)$/.test(s)) return "X";
  return null;
}

export const PROVINCE_CODES: Record<string, string> = {
  AB: "Alberta",
  BC: "British Columbia",
  MB: "Manitoba",
  NB: "New Brunswick",
  NL: "Newfoundland and Labrador",
  NS: "Nova Scotia",
  NT: "Northwest Territories",
  NU: "Nunavut",
  ON: "Ontario",
  PE: "Prince Edward Island",
  QC: "Quebec",
  SK: "Saskatchewan",
  YT: "Yukon",
};

export function readProvince(raw: string): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  const up = s.toUpperCase().replace(/\./g, "");
  if (PROVINCE_CODES[up]) return up;
  const alias: Record<string, string> = {
    PEI: "PE",
    NFLD: "NL",
    NF: "NL",
    PQ: "QC",
    NWT: "NT",
    YK: "YT",
  };
  if (alias[up]) return alias[up];
  const low = squash(s);
  for (const [code, name] of Object.entries(PROVINCE_CODES)) if (squash(name) === low) return code;
  if (low === "newfoundland" || low === "labrador") return "NL";
  if (low === "pei") return "PE";
  return null;
}

export function readMoney(raw: string): number | null {
  const s = String(raw ?? "")
    .replace(/[$,\s]|CAD/gi, "")
    .trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export type DateOrder = "ymd" | "mdy" | "dmy";

/** Which way round a column's slashed dates are, from the values that can tell. */
export function dateOrder(values: string[]): { order: DateOrder; sure: boolean } {
  let dmy = 0;
  let mdy = 0;
  for (const v of values) {
    const m = String(v || "")
      .trim()
      .match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
    if (!m) continue;
    if (Number(m[1]) > 12) dmy++;
    else if (Number(m[2]) > 12) mdy++;
  }
  if (dmy > mdy) return { order: "dmy", sure: true };
  if (mdy > 0) return { order: "mdy", sure: true };
  const anySlashed = values.some((v) =>
    /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(String(v || "").trim()),
  );
  return { order: anySlashed ? "mdy" : "ymd", sure: !anySlashed };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A date as YYYY-MM-DD, or null. Takes ISO, slashed (in the given order),
 *  "17 Apr 1985", "Apr 17, 1985" and Excel serial numbers. */
export function readDate(raw: string, order: DateOrder = "ymd"): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const iso = (y: number, m: number, d: number) => {
    if (y < 100) y += y > 30 ? 1900 : 2000;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d)
      return null;
    if (y < 1900 || y > 2100) return null;
    return dt.toISOString().slice(0, 10);
  };
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) return order === "dmy" ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]);
  m = s.match(/^(\d{1,2})[ -]([A-Za-z]{3,9})[ -,]*(\d{2,4})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) return iso(+m[3], mi + 1, +m[1]);
  }
  m = s.match(/^([A-Za-z]{3,9})[ .]+(\d{1,2}),?[ ]+(\d{2,4})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (mi >= 0) return iso(+m[3], mi + 1, +m[2]);
  }
  // An Excel serial (days since 1899-12-30), between 1900 and 2100.
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n > 365 && n < 73050) {
      const dt = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
      return dt.toISOString().slice(0, 10);
    }
  }
  return null;
}

/** Whole years from a birth date to a day (both YYYY-MM-DD). */
export function ageOn(dob: string, on: string): number {
  const [by, bm, bd] = dob.split("-").map(Number);
  const [y, m, d] = on.split("-").map(Number);
  let a = y - by;
  if (m < bm || (m === bm && d < bd)) a--;
  return a;
}

export type Member = {
  row: number;
  first: string;
  last: string;
  dob: string | null;
  age: number | null;
  sex: "F" | "M" | "X" | null;
  coverage: Coverage | null;
  salary: number | null;
  occupation: string;
  province: string | null;
  hire: string | null;
  klass: string;
};

export type ReadResult = {
  members: Member[];
  /** Data rows skipped: blank, the template's examples, or # notes. */
  skipped: number;
  dateNote: string | null;
};

/** Read the rows under the header with the given column map. */
export function readMembers(
  rows: string[][],
  headerRow: number,
  cols: Record<Field, number>,
  effective: string,
): ReadResult {
  const cell = (r: string[], f: Field) => (cols[f] >= 0 ? String(r[cols[f]] ?? "").trim() : "");
  const body = rows.slice(headerRow + 1);
  const dobOrder = dateOrder(body.map((r) => cell(r, "dob")));
  const hireOrder = dateOrder(body.map((r) => cell(r, "hire")));
  const members: Member[] = [];
  let skipped = 0;
  body.forEach((r, i) => {
    const joined = r.join("").trim();
    if (
      !joined ||
      joined.startsWith("#") ||
      String(r[0] || "")
        .trim()
        .startsWith("#")
    ) {
      skipped++;
      return;
    }
    let first = cell(r, "first");
    let last = cell(r, "last");
    if (!first && !last && cols.name >= 0) {
      const full = cell(r, "name");
      if (full.includes(",")) {
        [last, first] = full.split(",", 2).map((x) => x.trim());
      } else {
        const parts = full.split(/\s+/);
        last = parts.length > 1 ? parts.pop()! : "";
        first = parts.join(" ");
      }
    }
    // Fathom's template ships two example rows; a census left with them in
    // would count two fake people.
    if (/^example$/i.test(last)) {
      skipped++;
      return;
    }
    const dob = readDate(cell(r, "dob"), dobOrder.order);
    const statedAge = readMoney(cell(r, "age"));
    const age = dob ? ageOn(dob, effective) : statedAge != null ? Math.floor(statedAge) : null;
    members.push({
      row: headerRow + 2 + i,
      first,
      last,
      dob,
      age,
      sex: readSex(cell(r, "sex")),
      coverage: readCoverage(cell(r, "coverage")),
      salary: readMoney(cell(r, "salary")),
      occupation: cell(r, "occupation"),
      province: readProvince(cell(r, "province")),
      hire: readDate(cell(r, "hire"), hireOrder.order),
      klass: cell(r, "klass"),
    });
  });
  const dateNote = !dobOrder.sure
    ? "Every birth date could be read either way round (like 04/05/1985). They were read month first; if they're day first, save the file with dates as YYYY-MM-DD."
    : null;
  return { members, skipped, dateNote };
}

export const AGE_BANDS: { label: string; lo: number; hi: number }[] = [
  { label: "Under 30", lo: 0, hi: 29 },
  { label: "30 to 39", lo: 30, hi: 39 },
  { label: "40 to 49", lo: 40, hi: 49 },
  { label: "50 to 59", lo: 50, hi: 59 },
  { label: "60 to 64", lo: 60, hi: 64 },
  { label: "65 and over", lo: 65, hi: 200 },
];

export type Summary = {
  rows: number;
  enrolled: number;
  waived: number;
  coverage: Record<Coverage | "unknown", number>;
  averageAge: number | null;
  bands: { label: string; n: number }[];
  sex: { F: number; M: number; X: number; unknown: number };
  provinces: { code: string; n: number }[];
  salaryVolume: number;
  salaried: number;
  averageSalary: number | null;
  classes: { name: string; n: number }[];
  flags: string[];
};

/** The census in figures: those enrolled in health and dental, and everyone for
 *  the salaries life and disability are written on. */
export function summarize(members: Member[]): Summary {
  const enrolled = members.filter((m) => m.coverage !== "waived");
  const coverage = { single: 0, couple: 0, family: 0, waived: 0, unknown: 0 };
  for (const m of members) coverage[m.coverage ?? "unknown"]++;
  const ages = enrolled.map((m) => m.age).filter((a): a is number => a != null);
  const sex = { F: 0, M: 0, X: 0, unknown: 0 };
  for (const m of enrolled) sex[m.sex ?? "unknown"]++;
  const prov = new Map<string, number>();
  for (const m of enrolled) prov.set(m.province || "?", (prov.get(m.province || "?") || 0) + 1);
  const cls = new Map<string, number>();
  for (const m of enrolled) if (m.klass) cls.set(m.klass, (cls.get(m.klass) || 0) + 1);
  // Life and disability can't be waived: someone who waived health and dental is
  // still in the salary volume.
  const withSalary = members.filter((m) => m.salary != null && m.salary > 0);
  const volume = withSalary.reduce((s, m) => s + (m.salary || 0), 0);

  const flags: string[] = [];
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const noAge = enrolled.filter((m) => m.age == null).length;
  if (noAge) flags.push(`${count(noAge, "member has", "members have")} no birth date or age.`);
  const noSex = sex.unknown;
  if (noSex) flags.push(`${count(noSex, "member has", "members have")} no sex given.`);
  if (coverage.unknown)
    flags.push(
      `${count(coverage.unknown, "member's", "members'")} coverage couldn't be read (expected Single, Couple, Family or Waived).`,
    );
  const noSalary = members.length - withSalary.length;
  if (noSalary && withSalary.length)
    flags.push(
      `${count(noSalary, "member has", "members have")} no salary: life, AD&D, LTD and STD need it.`,
    );
  if (!withSalary.length && members.length)
    flags.push("No salaries: life, AD&D, LTD and STD can't be sized without them.");
  const hourly = withSalary.filter((m) => (m.salary || 0) < 300).length;
  if (hourly)
    flags.push(
      `${count(hourly, "salary looks", "salaries look")} hourly (under $300): the template wants the annual figure.`,
    );
  const old = enrolled.filter((m) => (m.age ?? 0) >= 65).length;
  if (old)
    flags.push(
      `${count(old, "member is", "members are")} 65 or over: most plans end or reduce LTD, life and health at 65 or 70.`,
    );
  const young = enrolled.filter((m) => m.age != null && m.age < 16).length;
  if (young)
    flags.push(
      `${count(young, "age is", "ages are")} under 16: check the birth dates (a dependant on the employee list?).`,
    );
  const qc = enrolled.filter((m) => m.province === "QC").length;
  if (qc)
    flags.push(`${count(qc, "member is", "members are")} in Quebec, which Fathom doesn't price.`);
  const noProv = prov.get("?") || 0;
  if (noProv && noProv < enrolled.length)
    flags.push(`${count(noProv, "member has", "members have")} no province.`);
  const seen = new Map<string, number>();
  for (const m of members) {
    if (!m.first && !m.last) continue;
    const k = `${m.first}|${m.last}|${m.dob || ""}`.toLowerCase();
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  const dups = [...seen.values()].filter((n) => n > 1).length;
  if (dups)
    flags.push(
      `${count(dups, "person appears", "people appear")} more than once (same name and birth date).`,
    );

  return {
    rows: members.length,
    enrolled: enrolled.length,
    waived: coverage.waived,
    coverage,
    averageAge: ages.length
      ? Math.round((ages.reduce((a, b) => a + b, 0) / ages.length) * 10) / 10
      : null,
    bands: AGE_BANDS.map((b) => ({
      label: b.label,
      n: ages.filter((a) => a >= b.lo && a <= b.hi).length,
    })),
    sex,
    provinces: [...prov.entries()]
      .filter(([c]) => c !== "?")
      .sort((a, b) => b[1] - a[1])
      .map(([code, n]) => ({ code, n })),
    salaryVolume: Math.round(volume),
    salaried: withSalary.length,
    averageSalary: withSalary.length ? Math.round(volume / withSalary.length) : null,
    classes: [...cls.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
    flags,
  };
}

/** Fathom's template columns, in order (Fathom's /api/quote/template). */
export const TEMPLATE_HEADERS = [
  "First Name",
  "Last Name",
  "Date of Birth",
  "Sex",
  "Coverage",
  "Annual Salary",
  "Occupation",
  "Province",
  "Hire Date",
];

const csvCell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const COVERAGE_WORD: Record<Coverage, string> = {
  single: "Single",
  couple: "Couple",
  family: "Family",
  waived: "Waived",
};

/** The census rewritten in Fathom's template, ready to upload to Fathom. */
export function toTemplateCsv(members: Member[]): string {
  const lines = [TEMPLATE_HEADERS.join(",")];
  for (const m of members) {
    lines.push(
      [
        m.first,
        m.last,
        m.dob || "",
        m.sex || "",
        m.coverage ? COVERAGE_WORD[m.coverage] : "",
        m.salary != null ? String(Math.round(m.salary)) : "",
        m.occupation,
        m.province || "",
        m.hire || "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

/** The first of next month: the usual effective date to age a census to. */
export function nextFirst(today: Date = new Date()): string {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  return d.toISOString().slice(0, 10);
}
