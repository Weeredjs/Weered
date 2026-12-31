"use client";

// The gap finder's two halves (lib/gapFinder.ts), for the census room on a
// firm's floor: the plan's terms to fill in, and what the group could add.
import { useState } from "react";
import { gapText, type GapResult, type PlanTerms } from "@/lib/gapFinder";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

type NumKey = {
  [K in keyof PlanTerms]: PlanTerms[K] extends number | null ? K : never;
}[keyof PlanTerms];
type YesKey = {
  [K in keyof PlanTerms]: PlanTerms[K] extends boolean ? K : never;
}[keyof PlanTerms];

export function PlanTermsForm({
  terms,
  onChange,
}: {
  terms: PlanTerms;
  onChange: (t: PlanTerms) => void;
}) {
  const set = (p: Partial<PlanTerms>) => onChange({ ...terms, ...p });
  const num = (k: NumKey, label: string, pre: string, post: string, hint = "") => (
    <label className="pc-field">
      <span className="pc-label">{label}</span>
      <span className="pc-input">
        {pre && <i>{pre}</i>}
        <input
          inputMode="decimal"
          value={terms[k] ?? ""}
          onChange={(e) => {
            const v = e.target.value.replace(/[$,\s]/g, "");
            if (v === "") return set({ [k]: null });
            const n = Number(v);
            if (Number.isFinite(n) && n >= 0) set({ [k]: n });
          }}
        />
        {post && <i>{post}</i>}
      </span>
      {hint && <span className="pc-hint">{hint}</span>}
    </label>
  );
  const yes = (k: YesKey, label: string) => (
    <label className="gf-yes">
      <input type="checkbox" checked={terms[k]} onChange={(e) => set({ [k]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <fieldset>
      <legend>3 · The plan</legend>
      <p className="pc-sub">
        From the booklet or the rate page. Leave a figure blank if it has none.
      </p>
      <div className="pc-row">
        <label className="pc-field">
          <span className="pc-label">Life pays</span>
          <select
            value={terms.lifeBasis}
            onChange={(e) => set({ lifeBasis: e.target.value === "flat" ? "flat" : "multiple" })}
          >
            <option value="multiple">Times salary</option>
            <option value="flat">A flat amount</option>
          </select>
        </label>
        {terms.lifeBasis === "flat"
          ? num("lifeFlat", "Life amount", "$", "")
          : num("lifeMultiple", "How many times", "", "× salary")}
        {num("lifeMax", "Life maximum", "$", "")}
        {num("lifeNem", "Life non-evidence maximum", "$", "")}
        {num("lifeReduceAge", "Life reduces at", "", "years old")}
      </div>
      <div className="gf-yeses">{yes("ltd", "Has LTD")}</div>
      {terms.ltd && (
        <div className="pc-row">
          {num("ltdPercent", "LTD pays", "", "% of pay", "one flat percentage")}
          {num("ltdMax", "LTD maximum", "$", "a month")}
          {num("ltdNem", "LTD non-evidence maximum", "$", "a month")}
          {num("ltdEndAge", "LTD ends at", "", "years old")}
        </div>
      )}
      <div className="gf-yeses">
        {yes("dependentLife", "Has dependent life")}
        {yes("optionalLife", "Has optional life")}
        {yes("criticalIllness", "Has critical illness")}
      </div>
    </fieldset>
  );
}

export function GapList({ result, effective }: { result: GapResult; effective: string }) {
  const [copied, setCopied] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(gapText(result, effective));
      setCopied("Copied");
    } catch {
      setCopied("Copy didn't work here");
    }
    window.setTimeout(() => setCopied(""), 2500);
  };
  return (
    <div className="gf">
      <p className="pc-who">WHAT THIS GROUP COULD ADD</p>
      {result.gaps.length === 0 ? (
        <p className="pc-line">
          Nothing to add on these terms. Check the maximums and the lines in step 3.
        </p>
      ) : (
        <ul className="gf-list">
          {result.gaps.map((g) => (
            <li key={g.id}>
              <span className="gf-n">{g.n}</span>
              <span className="gf-what">
                <b>{g.title}</b>
                <small>{g.note}</small>
              </span>
              {!!g.amount && (
                <span className="gf-amt">
                  {money(g.amount)}
                  <small>{g.per === "month" ? "a month" : "of life"}</small>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {result.bands.length > 0 && (
        <table className="pc-table">
          <thead>
            <tr>
              <th>Life above the maximum</th>
              <th>Members</th>
              <th>Volume</th>
            </tr>
          </thead>
          <tbody>
            {result.bands.map((b) => (
              <tr key={b.label}>
                <td>{b.label}</td>
                <td>{b.n}</td>
                <td>{money(b.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {result.notes.length > 0 && (
        <ul className="pc-notes">
          {result.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {result.gaps.length > 0 && (
        <div className="pc-acts">
          <button type="button" className="pc-ghost" onClick={() => void copy()}>
            {copied || "Copy the counts"}
          </button>
        </div>
      )}
      <p className="pc-fine">
        Counts, not names: the census was given to run the group plan. To reach the people behind a
        count, offer the employer a session and let them ask.
      </p>
    </div>
  );
}

export const GF_CSS = `
.gf{display:flex;flex-direction:column;gap:10px;padding-top:14px;border-top:1px solid rgba(239,159,39,.28)}
.gf-yeses{display:flex;flex-wrap:wrap;gap:6px 16px;margin:2px 0 10px}
.gf-yes{display:inline-flex;align-items:center;gap:8px;font-size:14px;cursor:pointer;color:rgba(233,238,245,.85)}
.gf-yes input{width:16px;height:16px;accent-color:#EF9F27}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .gf-list{list-style:none!important;margin:0!important;padding:0!important;display:flex;flex-direction:column;gap:6px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .gf-list li{display:grid!important;grid-template-columns:44px minmax(0,1fr) auto;align-items:center;gap:10px;margin:0!important;padding:9px 12px;border-radius:8px;background:rgba(12,33,64,.7)}
.gf-n{font-size:24px;font-weight:700;text-align:center;color:#EF9F27;font-variant-numeric:tabular-nums}
.gf-what{display:flex;flex-direction:column;gap:1px;min-width:0}
.gf-what b{font-size:14.5px;color:#fff}
.gf-what small,.gf-amt small{font-size:12.5px;line-height:1.35;color:rgba(233,238,245,.62)}
.gf-amt{display:flex;flex-direction:column;align-items:flex-end;font-size:15px;font-weight:700;color:#fff;white-space:nowrap;font-variant-numeric:tabular-nums}
.gf-amt small{font-weight:400}
`;
