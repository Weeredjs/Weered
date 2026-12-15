"use client";

// The census room (lib/census.ts reads, lib/xlsxRead.ts opens .xlsx): Fathom's
// template to download, or the broker's own file; the census read in the
// browser, its columns matched by header, the group in figures, what needs
// fixing, and the census written back in Fathom's template to upload there.
// No pricing on Reply All (James's 11-12 ruling: no prices on either site);
// Fathom prices it. Nothing typed or dropped here leaves the page.
import { useMemo, useRef, useState } from "react";
import {
  FIELDS,
  PROVINCE_CODES,
  findHeader,
  matchColumns,
  nextFirst,
  parseCsv,
  readMembers,
  summarize,
  toTemplateCsv,
  type Field,
} from "@/lib/census";
import { readXlsx } from "@/lib/xlsxRead";
import { START_TERMS, findGaps, type PlanTerms } from "@/lib/gapFinder";
import { PC_CSS } from "../paycheque/PaychequeCalc";
import FathomNext from "./FathomNext";
import { GF_CSS, GapList, PlanTermsForm } from "./GapFinder";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

type Loaded = { file: string; rows: string[][]; header: number; cols: Record<Field, number> };

/** `gaps`: on a firm's floor, with the gap finder (components/office/FloorWork.tsx). */
export default function CensusRoom({ gaps = false }: { gaps?: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [effective, setEffective] = useState(nextFirst());
  const [over, setOver] = useState(false);
  const [terms, setTerms] = useState<PlanTerms>(START_TERMS);
  const input = useRef<HTMLInputElement>(null);

  const open = async (f: File | undefined | null) => {
    setError("");
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      setError(
        "That file is over 10 MB. A census is usually far smaller: save just the staff sheet.",
      );
      return;
    }
    try {
      const name = f.name.toLowerCase();
      let rows: string[][];
      if (name.endsWith(".xlsx") || name.endsWith(".xlsm"))
        rows = await readXlsx(await f.arrayBuffer());
      else if (name.endsWith(".xls"))
        throw new Error("An old .xls file: open it in Excel and save it as .xlsx or .csv.");
      else rows = parseCsv(await f.text());
      rows = rows.filter((r) => r.some((c) => String(c || "").trim()));
      if (rows.length < 2) throw new Error("No rows under a header were found in that file.");
      const header = findHeader(rows);
      setLoaded({ file: f.name, rows, header, cols: matchColumns(rows[header]) });
    } catch (e: any) {
      setLoaded(null);
      setError(
        String(e?.message || "").startsWith("An old") ||
          String(e?.message || "").startsWith("No rows")
          ? e.message
          : "That file couldn't be read. Save it as .csv or .xlsx and try again.",
      );
    }
  };

  const read = useMemo(
    () => (loaded ? readMembers(loaded.rows, loaded.header, loaded.cols, effective) : null),
    [loaded, effective],
  );
  const s = useMemo(() => (read ? summarize(read.members) : null), [read]);
  const found = useMemo(
    () => (gaps && read ? findGaps(read.members, terms) : null),
    [gaps, read, terms],
  );
  const headerCells = loaded ? loaded.rows[loaded.header] : [];
  const missingCore = loaded
    ? (["dob", "coverage"] as Field[]).filter(
        (f) => loaded.cols[f] < 0 && !(f === "dob" && loaded.cols.age >= 0),
      )
    : [];

  const setCol = (f: Field, i: number) =>
    setLoaded((l) => (l ? { ...l, cols: { ...l.cols, [f]: i } } : l));

  const downloadClean = () => {
    if (!read) return;
    const blob = new Blob([toTemplateCsv(read.members)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(loaded?.file || "census").replace(/\.[^.]+$/, "")} - Fathom template.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <div className="pc cr">
      <style>{PC_CSS + CR_CSS + (gaps ? GF_CSS : "")}</style>
      <div className="pc-in">
        <fieldset>
          <legend>1 · The census</legend>
          <p className="pc-sub">
            Use Fathom&apos;s template, or drop in the file you already have: a payroll export or a
            carrier&apos;s census. Its columns are matched by their names.
          </p>
          <div className="pc-acts" style={{ marginBottom: 10 }}>
            <a className="cr-btn cr-ghost" href="/downloads/fathom-census-template.csv" download>
              Download the template (.csv)
            </a>
          </div>
          <div
            className={`cr-drop${over ? " is-over" : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => input.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void open(e.dataTransfer.files?.[0]);
            }}
          >
            <b>{loaded ? loaded.file : "Drop the census here"}</b>
            <span>
              {loaded
                ? "Drop another file to replace it"
                : "or click to choose a .csv or .xlsx file"}
            </span>
            <input
              ref={input}
              type="file"
              accept=".csv,.txt,.tsv,.xlsx,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              hidden
              onChange={(e) => {
                void open(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          {error && <p className="cr-err">{error}</p>}
          <div className="pc-row" style={{ marginTop: 10 }}>
            <label className="pc-field">
              <span className="pc-label">Effective date</span>
              <span className="pc-input">
                <input
                  type="date"
                  value={effective}
                  onChange={(e) => setEffective(e.target.value || nextFirst())}
                />
              </span>
              <span className="pc-hint">ages are worked out on this day</span>
            </label>
          </div>
        </fieldset>

        {loaded && (
          <fieldset>
            <legend>2 · Columns</legend>
            <p className="pc-sub">
              What each column of {loaded.file} holds. Change any that were matched wrong.
            </p>
            <div className="cr-cols">
              {FIELDS.filter((f) => f.id !== "name" || loaded.cols.first < 0).map((f) => (
                <label key={f.id} className="pc-field">
                  <span className="pc-label">{f.label}</span>
                  <select
                    value={loaded.cols[f.id]}
                    onChange={(e) => setCol(f.id, Number(e.target.value))}
                  >
                    <option value={-1}>Not in this file</option>
                    {headerCells.map((h, i) => (
                      <option key={i} value={i}>
                        {String(h || "").trim() || `Column ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {missingCore.length > 0 && (
              <p className="cr-err">
                No{" "}
                {missingCore
                  .map((f) => (f === "dob" ? "birth date or age" : "coverage"))
                  .join(" or ")}{" "}
                column was found. Pick it above if the file has one under another name.
              </p>
            )}
          </fieldset>
        )}
        {gaps && loaded && <PlanTermsForm terms={terms} onChange={setTerms} />}
      </div>

      <section className="pc-out" aria-live="polite">
        <p className="cr-brand">
          <img src="/brand/replyall/fathom.png" alt="" width={22} height={22} /> Census room, by
          Fathom
        </p>
        {!s ? (
          <>
            <p className="pc-line">
              Drop a census on the left. You&apos;ll see the group in figures here: who&apos;s
              enrolled, their ages, coverage and salaries, and anything to fix before it&apos;s
              quoted.{gaps ? " Add the plan's terms and it sizes what the group could add." : ""}
            </p>
            <p className="pc-fine">
              The file is read in your browser. Nothing in it, names included, is sent anywhere.
            </p>
          </>
        ) : (
          <>
            <div className="pc-pair">
              <div>
                <span>Enrolled</span>
                <b>{s.enrolled}</b>
                <small>
                  {s.waived ? `${s.waived} waived, ` : ""}
                  {s.rows} on the census
                </small>
              </div>
              <div>
                <span>Average age</span>
                <b>{s.averageAge ?? "–"}</b>
                <small>on {effective}</small>
              </div>
              <div>
                <span>Salary volume</span>
                <b>{s.salaried ? money(s.salaryVolume) : "–"}</b>
                <small>
                  {s.averageSalary
                    ? `${money(s.averageSalary)} on average${s.waived ? ", waivers included" : ""}`
                    : "no salaries"}
                </small>
              </div>
              <div>
                <span>Province</span>
                <b>{s.provinces[0]?.code || "–"}</b>
                <small>
                  {s.provinces.length > 1
                    ? s.provinces.map((p) => `${p.code} ${p.n}`).join(" · ")
                    : s.provinces[0]
                      ? PROVINCE_CODES[s.provinces[0].code]
                      : "not given"}
                </small>
              </div>
            </div>

            <table className="pc-table">
              <thead>
                <tr>
                  <th>Coverage</th>
                  <th>Members</th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {(["single", "couple", "family"] as const).map((c) => (
                  <tr key={c}>
                    <td style={{ textTransform: "capitalize" }}>{c}</td>
                    <td>{s.coverage[c]}</td>
                    <td>{pct(s.coverage[c], s.enrolled)}</td>
                  </tr>
                ))}
                {s.coverage.unknown > 0 && (
                  <tr>
                    <td>Not read</td>
                    <td>{s.coverage.unknown}</td>
                    <td>{pct(s.coverage.unknown, s.enrolled)}</td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="cr-bands" aria-label="Enrolled members by age">
              {s.bands.map((b) => {
                const max = Math.max(1, ...s.bands.map((x) => x.n));
                return (
                  <div key={b.label} className="cr-band">
                    <span>{b.label}</span>
                    <i style={{ width: b.n ? `${Math.max(3, (b.n / max) * 100)}%` : 0 }} />
                    <b>{b.n}</b>
                  </div>
                );
              })}
            </div>
            <p className="pc-fine">
              Sex: {s.sex.F} female, {s.sex.M} male
              {s.sex.X ? `, ${s.sex.X} another` : ""}
              {s.sex.unknown ? `, ${s.sex.unknown} not given` : ""}
              {s.classes.length > 1
                ? ` · Classes: ${s.classes.map((c) => `${c.name} ${c.n}`).join(", ")}`
                : ""}
            </p>

            {(s.flags.length > 0 || read?.dateNote) && (
              <div className="cr-flags">
                <b>Before it&apos;s quoted</b>
                <ul className="pc-notes">
                  {read?.dateNote && <li>{read.dateNote}</li>}
                  {s.flags.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            )}

            {found && <GapList result={found} effective={effective} />}
            <FathomNext onDownload={downloadClean} />
            {!gaps && (
              <p className="pc-fine">
                On your firm&apos;s floor, the gap finder sizes what the group could add: life and
                LTD above the plan&apos;s maximums, and the lines it doesn&apos;t have.{" "}
                <a href="/firm" target="_blank" rel="noopener">
                  About a floor
                </a>
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}

const CR_CSS = `
.cr-btn{display:inline-flex;align-items:center;min-height:40px;padding:0 16px;font-size:15px;font-weight:700;text-decoration:none!important;border-radius:8px;color:#14121F;background:#EF9F27}
.cr-ghost{color:#F6C36A!important;background:transparent;border:1px solid rgba(239,159,39,.5)}
.cr-drop{display:flex;flex-direction:column;align-items:center;gap:4px;padding:26px 14px;text-align:center;cursor:pointer;border:1.5px dashed rgba(239,159,39,.45);border-radius:10px;background:rgba(6,20,42,.6)}
.cr-drop.is-over,.cr-drop:hover,.cr-drop:focus-visible{border-color:#EF9F27;background:rgba(239,159,39,.08);outline:none}
.cr-drop b{font-size:16px;color:#fff;word-break:break-all}
.cr-drop span{font-size:13px;color:rgba(233,238,245,.6)}
.cr-err{margin:8px 0 0!important;font-size:14px!important;color:#F6C36A!important}
.cr-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.cr-brand{display:flex;align-items:center;gap:8px;margin:0!important;font-size:13px!important;font-weight:700;letter-spacing:.06em;color:rgba(233,238,245,.75)!important}
.cr-brand img{border-radius:6px;background:#0a1d35}
.cr-bands{display:flex;flex-direction:column;gap:5px}
.cr-band{display:grid;grid-template-columns:92px 1fr 34px;align-items:center;gap:8px;font-size:13px;color:rgba(233,238,245,.75)}
.cr-band i{display:block;height:10px;border-radius:3px;background:#EF9F27}
.cr-band b{text-align:right;color:#fff;font-variant-numeric:tabular-nums}
.cr-flags{padding:10px 12px;border-radius:8px;border:1px solid rgba(239,159,39,.35);background:rgba(239,159,39,.06)}
.cr-flags > b{display:block;margin-bottom:6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#F6C36A}
`;
