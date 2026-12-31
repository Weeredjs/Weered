"use client";

// The paycheque calculator's page (lib/paycheque.ts does the arithmetic). The
// figures it opens with are an example plan, said so; everything recalculates
// as it's typed, and the link carries the figures, so a broker can send a
// client the exact calculation they're looking at.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  LINE_LABEL,
  PAY_SCHEDULES,
  PROVINCES,
  paycheque,
  type LineId,
  type PlanInput,
  type Province,
} from "@/lib/paycheque";

type Form = Record<string, string>;

const EXAMPLE: Form = {
  province: "NS",
  payPeriods: "26",
  salary: "60000",
  health: "185",
  dental: "95",
  other: "",
  lifeMultiple: "1",
  lifeMax: "100000",
  lifeRate: "0.22",
  addRate: "0.03",
  ltdPct: "66.7",
  ltdMax: "5000",
  ltdRate: "2.75",
  stdPct: "",
  stdMax: "",
  stdRate: "",
  e_health: "50",
  e_dental: "50",
  e_other: "100",
  e_life: "100",
  e_add: "100",
  e_ltd: "0",
  e_std: "100",
  marginalPct: "",
};

const LINES: LineId[] = ["health", "dental", "other", "life", "add", "ltd", "std"];

const num = (s: string | undefined): number | null => {
  const n = parseFloat(String(s ?? "").replace(/[$,%\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", minimumFractionDigits: 2 });

function toInput(f: Form): PlanInput {
  const employerPct = Object.fromEntries(LINES.map((l) => [l, num(f[`e_${l}`]) ?? 0])) as Record<
    LineId,
    number
  >;
  return {
    province: (PROVINCES.some((p) => p.id === f.province) ? f.province : "NS") as Province,
    payPeriods: num(f.payPeriods) || 26,
    salary: num(f.salary) || 0,
    health: num(f.health),
    dental: num(f.dental),
    other: num(f.other),
    lifeMultiple: num(f.lifeMultiple),
    lifeMax: num(f.lifeMax),
    lifeRate: num(f.lifeRate),
    addRate: num(f.addRate),
    ltdPct: num(f.ltdPct),
    ltdMax: num(f.ltdMax),
    ltdRate: num(f.ltdRate),
    stdPct: num(f.stdPct),
    stdMax: num(f.stdMax),
    stdRate: num(f.stdRate),
    employerPct,
    marginalPct: num(f.marginalPct),
  };
}

/** The figures in the link: #p=<base64url JSON>, only the keys it knows. */
function readLink(): Form | null {
  try {
    const m = window.location.hash.match(/[#&]p=([A-Za-z0-9_-]+)/);
    if (!m) return null;
    const b = m[1].replace(/-/g, "+").replace(/_/g, "/");
    const j = JSON.parse(decodeURIComponent(escape(atob(b))));
    const out: Form = {};
    for (const k of Object.keys(EXAMPLE))
      if (typeof j?.[k] === "string") out[k] = j[k].slice(0, 20);
    return out;
  } catch {
    return null;
  }
}
function writeLink(f: Form): string {
  const b = btoa(unescape(encodeURIComponent(JSON.stringify(f))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${window.location.origin}${window.location.pathname}#p=${b}`;
}

export function Field({
  label,
  k,
  f,
  set,
  hint,
  prefix,
  suffix,
}: {
  label: string;
  k: string;
  f: Form;
  set: (k: string, v: string) => void;
  hint?: string;
  prefix?: string;
  suffix?: string;
}) {
  return (
    <label className="pc-field">
      <span className="pc-label">{label}</span>
      <span className="pc-input">
        {prefix && <i>{prefix}</i>}
        <input
          inputMode="decimal"
          value={f[k] ?? ""}
          onChange={(e) => set(k, e.target.value)}
          aria-label={label}
        />
        {suffix && <i>{suffix}</i>}
      </span>
      {hint && <span className="pc-hint">{hint}</span>}
    </label>
  );
}

function Share({ k, f, set }: { k: LineId; f: Form; set: (k: string, v: string) => void }) {
  return <Field label="Company pays" k={`e_${k}`} f={f} set={set} suffix="%" />;
}

export default function PaychequeCalc() {
  const [f, setF] = useState<Form>(EXAMPLE);
  const [example, setExample] = useState(true);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const linked = readLink();
    if (linked) {
      setF({ ...EXAMPLE, ...linked });
      setExample(false);
    }
  }, []);
  const set = (k: string, v: string) => {
    setF((o) => ({ ...o, [k]: v }));
    setExample(false);
    setCopied(false);
  };
  const r = useMemo(() => paycheque(toInput(f)), [f]);
  const periods = num(f.payPeriods) || 26;
  const schedule = PAY_SCHEDULES.find((s) => s.periods === periods)?.label.split(" (")[0] || "";

  const copy = async () => {
    const url = writeLink(f);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.location.hash = url.split("#")[1];
    }
  };

  return (
    <div className="pc">
      <style>{PC_CSS}</style>
      <form className="pc-in" onSubmit={(e) => e.preventDefault()}>
        {example && (
          <p className="pc-example">
            These are example figures. Put in the plan&apos;s own rates and the employee&apos;s
            salary.
          </p>
        )}
        <fieldset>
          <legend>The employee</legend>
          <div className="pc-row">
            <label className="pc-field">
              <span className="pc-label">Province</span>
              <select value={f.province} onChange={(e) => set("province", e.target.value)}>
                {PROVINCES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="pc-field">
              <span className="pc-label">Paid</span>
              <select value={f.payPeriods} onChange={(e) => set("payPeriods", e.target.value)}>
                {PAY_SCHEDULES.map((s) => (
                  <option key={s.periods} value={String(s.periods)}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Salary" k="salary" f={f} set={set} prefix="$" suffix="/ yr" />
          </div>
        </fieldset>

        <fieldset>
          <legend>Health and dental</legend>
          <p className="pc-sub">
            The monthly rate for this employee&apos;s tier (single, couple, family).
          </p>
          <div className="pc-row">
            <Field label="Health" k="health" f={f} set={set} prefix="$" suffix="/ mo" />
            <Share k="health" f={f} set={set} />
          </div>
          <div className="pc-row">
            <Field label="Dental" k="dental" f={f} set={set} prefix="$" suffix="/ mo" />
            <Share k="dental" f={f} set={set} />
          </div>
          <div className="pc-row">
            <Field label="EAP, virtual care" k="other" f={f} set={set} prefix="$" suffix="/ mo" />
            <Share k="other" f={f} set={set} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Life and AD&amp;D</legend>
          <div className="pc-row">
            <Field label="Multiple of salary" k="lifeMultiple" f={f} set={set} suffix="×" />
            <Field label="To a maximum of" k="lifeMax" f={f} set={set} prefix="$" />
          </div>
          <div className="pc-row">
            <Field
              label="Life rate"
              k="lifeRate"
              f={f}
              set={set}
              prefix="$"
              hint="per $1,000, monthly"
            />
            <Share k="life" f={f} set={set} />
          </div>
          <div className="pc-row">
            <Field
              label="AD&D rate"
              k="addRate"
              f={f}
              set={set}
              prefix="$"
              hint="per $1,000, monthly"
            />
            <Share k="add" f={f} set={set} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Disability</legend>
          <div className="pc-row">
            <Field
              label="LTD pays"
              k="ltdPct"
              f={f}
              set={set}
              suffix="%"
              hint="of monthly earnings"
            />
            <Field label="To a maximum of" k="ltdMax" f={f} set={set} prefix="$" suffix="/ mo" />
          </div>
          <div className="pc-row">
            <Field
              label="LTD rate"
              k="ltdRate"
              f={f}
              set={set}
              prefix="$"
              hint="per $100 of benefit, monthly"
            />
            <Share k="ltd" f={f} set={set} />
          </div>
          <div className="pc-row">
            <Field
              label="STD pays"
              k="stdPct"
              f={f}
              set={set}
              suffix="%"
              hint="of weekly earnings"
            />
            <Field label="To a maximum of" k="stdMax" f={f} set={set} prefix="$" suffix="/ wk" />
          </div>
          <div className="pc-row">
            <Field
              label="STD rate"
              k="stdRate"
              f={f}
              set={set}
              prefix="$"
              hint="per $10 of benefit, monthly"
            />
            <Share k="std" f={f} set={set} />
          </div>
          <p className="pc-sub">Leave a rate empty when the plan doesn&apos;t have that benefit.</p>
        </fieldset>

        <fieldset>
          <legend>Optional</legend>
          <div className="pc-row">
            <Field
              label="Employee's marginal tax rate"
              k="marginalPct"
              f={f}
              set={set}
              suffix="%"
              hint="to show the tax on the taxable benefit"
            />
          </div>
        </fieldset>
      </form>

      <section className="pc-out" id="pc-out" aria-live="polite">
        <p className="pc-who">
          {money(num(f.salary) || 0).replace(/\.00$/, "")} a year ·{" "}
          {PROVINCES.find((p) => p.id === f.province)?.name}
        </p>
        <div className="pc-big">
          <span>Comes off each paycheque</span>
          <b>{money(r.perPay.deduction)}</b>
          <small>
            {schedule ? `${schedule}, ` : ""}
            {money(r.yearly.deduction)} a year
          </small>
        </div>
        <div className="pc-pair">
          <div>
            <span>Taxable benefit each pay</span>
            <b>{money(r.perPay.taxableBenefit)}</b>
            <small>the company&apos;s share of life</small>
          </div>
          <div>
            <span>Company pays</span>
            <b>{money(r.monthly.company)}</b>
            <small>a month for this employee</small>
          </div>
        </div>
        {r.perPay.taxOnBenefit !== null && (
          <p className="pc-line">
            Tax on the taxable benefit: about <b>{money(r.perPay.taxOnBenefit)}</b> a paycheque, so
            take-home pay drops by about <b>{money(r.perPay.takeHomeChange)}</b>.
          </p>
        )}

        {r.lines.length > 0 ? (
          <table className="pc-table">
            <thead>
              <tr>
                <th>Monthly</th>
                <th>Premium</th>
                <th>Company</th>
                <th>Employee</th>
              </tr>
            </thead>
            <tbody>
              {r.lines.map((l) => (
                <tr key={l.id}>
                  <td>
                    {LINE_LABEL[l.id]}
                    <small>
                      {l.basis}
                      {l.taxPct ? ` · ${l.taxPct}% tax ${money(l.tax)}` : ""}
                    </small>
                  </td>
                  <td>{money(l.total)}</td>
                  <td>{money(l.company)}</td>
                  <td>{money(l.employee)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{money(r.monthly.total)}</td>
                <td>{money(r.monthly.company)}</td>
                <td>{money(r.monthly.employee)}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="pc-line">Put in a rate to see the plan&apos;s cost.</p>
        )}

        <ul className="pc-notes">
          {r.monthly.tax > 0 && (
            <li>
              {f.province === "ON"
                ? "Ontario adds 8% retail sales tax to every group premium."
                : "Manitoba adds 7% retail sales tax to life, AD&D and disability premiums (not health or dental)."}{" "}
              It&apos;s included above.
            </li>
          )}
          {r.disability.ltd && (
            <li>
              LTD benefits would be <b>{r.disability.ltd}</b>
              {r.disability.ltd === "taxable"
                ? ": the company pays part of the premium."
                : ": the employee pays all of the premium."}
            </li>
          )}
          {r.disability.std && (
            <li>
              STD benefits would be <b>{r.disability.std}</b>
              {r.disability.std === "taxable"
                ? ": the company pays part of the premium."
                : ": the employee pays all of the premium."}
            </li>
          )}
          <li>
            The company&apos;s share of group life is added to the employee&apos;s income each pay.
            Health, dental, AD&amp;D and disability premiums the company pays aren&apos;t.
          </li>
          <li>Quebec isn&apos;t covered: its rules differ.</li>
        </ul>

        <div className="pc-acts">
          <button type="button" onClick={copy}>
            {copied ? "Link copied" : "Copy link to these figures"}
          </button>
          <button type="button" className="pc-ghost" onClick={() => window.print()}>
            Print
          </button>
        </div>
        <p className="pc-fine">
          An estimate from the rates you enter, rounded to the cent. Check a real payroll against
          the carrier&apos;s billing.
        </p>
      </section>
      {/* On a phone the answer is far below the form: its headline stays in view.
          On <body>: the frosted sheet's blur would pin it to the sheet, not the screen. */}
      {mounted &&
        createPortal(
          <a className="pc-dock" href="#pc-out">
            <span>Each paycheque</span>
            <b>{money(r.perPay.deduction)}</b>
          </a>,
          document.body,
        )}
    </div>
  );
}

export const PC_CSS = `
.pc{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:22px;align-items:start;margin-top:6px}
@media (max-width:860px){.pc{grid-template-columns:1fr}}
.pc-in{display:flex;flex-direction:column;gap:14px}
.pc fieldset{margin:0;padding:14px 14px 10px;border:1px solid rgba(255,255,255,.08);border-radius:10px;background:rgba(12,33,64,.55)}
.pc legend{padding:0 6px;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#F6C36A}
.pc-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:8px}
.pc-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.pc-label{font-size:13.5px;font-weight:600;color:rgba(233,238,245,.85)}
.pc-hint{font-size:12px;color:rgba(233,238,245,.55)}
.pc-sub{margin:0 0 10px!important;font-size:13.5px!important;color:rgba(233,238,245,.6)!important}
.pc-input{display:flex;align-items:center;gap:6px;padding:0 10px;background:rgba(6,20,42,.85);border:1px solid rgba(255,255,255,.14);border-radius:8px}
.pc-input:focus-within{border-color:#EF9F27}
.pc-input i{font-style:normal;font-size:14px;color:rgba(233,238,245,.5);white-space:nowrap}
.pc-input input{flex:1;min-width:0;padding:10px 0;font:inherit;font-size:16px;color:#fff;background:none;border:0;outline:none}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .pc-input input{background:none!important;border:0!important;box-shadow:none!important;padding:10px 0!important;border-radius:0!important}
.pc select{width:100%;box-sizing:border-box;padding:10px;font:inherit;font-size:15px;color:#fff;background:rgba(6,20,42,.85);border:1px solid rgba(255,255,255,.14);border-radius:8px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .pc select{background-color:rgba(6,20,42,.85)!important;border:1px solid rgba(255,255,255,.14)!important}
.pc select option{background:#0C2140;color:#EEF3F9}
.pc-example{margin:0!important;padding:10px 12px;border-radius:8px;border:1px dashed rgba(239,159,39,.5);font-size:14.5px!important;color:#F6C36A!important}
.pc-out{position:sticky;top:12px;display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:12px;background:rgba(6,20,42,.72);border:1px solid rgba(239,159,39,.28)}
.pc-who{margin:0!important;font-size:13px!important;letter-spacing:.06em;color:rgba(233,238,245,.6)!important}
.pc-big{display:flex;flex-direction:column;gap:2px}
.pc-big span,.pc-pair span{font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(233,238,245,.6)}
.pc-big b{font-size:44px;line-height:1.05;font-weight:700;color:#EF9F27;font-variant-numeric:tabular-nums}
.pc-big small,.pc-pair small{font-size:13px;color:rgba(233,238,245,.6)}
.pc-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pc-pair > div{display:flex;flex-direction:column;gap:2px;padding:10px;border-radius:8px;background:rgba(12,33,64,.7)}
.pc-pair b{font-size:22px;color:#fff;font-variant-numeric:tabular-nums}
.pc-line{margin:0!important;font-size:15px!important}
.pc-table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
.pc-table th{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:rgba(233,238,245,.55);font-weight:700;text-align:right;padding:6px 4px;border-bottom:1px solid rgba(255,255,255,.1)}
.pc-table th:first-child,.pc-table td:first-child{text-align:left}
.pc-table td{padding:7px 4px;text-align:right;border-bottom:1px solid rgba(255,255,255,.06);color:rgba(233,238,245,.9)}
.pc-table td small{display:block;font-size:11.5px;color:rgba(233,238,245,.5)}
.pc-table tfoot td{font-weight:700;color:#fff;border-bottom:0}
.pc-notes{margin:0!important;padding-left:18px!important}
.pc-notes li{font-size:13.5px!important;line-height:1.5!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .pc-notes{list-style:disc!important;padding-left:18px!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .pc-notes li{display:list-item!important;margin:0 0 6px!important}
.pc-notes li::marker{color:#EF9F27}
.pc-acts{display:flex;gap:8px;flex-wrap:wrap}
.pc-acts button{min-height:40px;padding:0 16px;font:inherit;font-size:15px;font-weight:700;cursor:pointer;color:#14121F;background:#EF9F27;border:0;border-radius:8px}
.pc-acts .pc-ghost{color:#F6C36A;background:transparent;border:1px solid rgba(239,159,39,.5)}
.pc-fine{margin:0!important;font-size:12.5px!important;color:rgba(233,238,245,.5)!important}
.pc-dock{display:none}
@media (max-width:860px){
  .pc-dock{position:fixed;left:12px;right:12px;bottom:12px;z-index:50;display:flex;align-items:center;justify-content:space-between;
    padding:12px 16px;border-radius:12px;text-decoration:none;background:rgba(6,20,42,.96);border:1px solid #EF9F27;box-shadow:0 10px 30px rgba(0,0,0,.45)}
  .pc-dock span{font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(233,238,245,.7)}
  .pc-dock b{font-size:22px;color:#EF9F27;font-variant-numeric:tabular-nums}
  .pc{padding-bottom:70px}
}
@media print{
  .pc-dock{display:none!important}
  .net-top,.net-foot,.pc-in,.pc-acts{display:none!important}
  .pc{display:block}.pc-out{position:static;border-color:#999;background:#fff}
  .pc-out *{color:#111!important}
}
`;
