"use client";

// The HSA calculator's page (lib/hsaCalc.ts does the arithmetic): a year of
// health and dental costs through a health spending account, against the pay
// it would take to cover them after tax. Same frame and fields as the
// paycheque calculator; example figures said to be examples.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { PROVINCES, type Province } from "@/lib/paycheque";
import { hsaVsPay } from "@/lib/hsaCalc";
import { Field, PC_CSS } from "../paycheque/PaychequeCalc";

type Form = Record<string, string>;
const EXAMPLE: Form = { province: "NS", claims: "3000", feePct: "10", marginalPct: "35" };

const num = (s: string | undefined) => {
  const n = parseFloat(String(s ?? "").replace(/[$,%\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", minimumFractionDigits: 2 });

export default function HsaCalc() {
  const [f, setF] = useState<Form>(EXAMPLE);
  const [example, setExample] = useState(true);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const set = (k: string, v: string) => {
    setF((o) => ({ ...o, [k]: v }));
    setExample(false);
  };
  const r = useMemo(
    () =>
      hsaVsPay({
        province: (PROVINCES.some((p) => p.id === f.province) ? f.province : "NS") as Province,
        claims: num(f.claims),
        feePct: num(f.feePct),
        marginalPct: num(f.marginalPct),
      }),
    [f],
  );
  const province = PROVINCES.find((p) => p.id === f.province)?.name || "";
  const ahead = r.saving > 0;

  return (
    <div className="pc">
      <style>{PC_CSS}</style>
      <form className="pc-in" onSubmit={(e) => e.preventDefault()}>
        {example && (
          <p className="pc-example">
            These are example figures. Put in the real costs, the administrator&apos;s fee and the
            employee&apos;s marginal tax rate.
          </p>
        )}
        <fieldset>
          <legend>The account</legend>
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
            <Field
              label="Health and dental costs"
              k="claims"
              f={f}
              set={set}
              prefix="$"
              suffix="/ yr"
              hint="what the account would pay in a year"
            />
          </div>
          <div className="pc-row">
            <Field
              label="Administrator's fee"
              k="feePct"
              f={f}
              set={set}
              suffix="%"
              hint="of the claims; ask the provider"
            />
            <Field
              label="Employee's marginal tax rate"
              k="marginalPct"
              f={f}
              set={set}
              suffix="%"
              hint="federal and provincial together"
            />
          </div>
        </fieldset>
      </form>

      <section className="pc-out" id="pc-out" aria-live="polite">
        <p className="pc-who">
          {money(r.claims).replace(/\.00$/, "")} of care · {province}
        </p>
        <div className="pc-big">
          <span>{ahead ? "The account saves" : "Paying out of pay costs less by"}</span>
          <b>{money(Math.abs(r.saving))}</b>
          <small>a year, against paying the same care out of pay</small>
        </div>
        <div className="pc-pair">
          <div>
            <span>Through the account</span>
            <b>{money(r.hsaCost)}</b>
            <small>${r.hsaPerDollar.toFixed(3)} per dollar of care</small>
          </div>
          <div>
            <span>Out of pay</span>
            <b>{money(r.payNeeded)}</b>
            <small>${r.payPerDollar.toFixed(3)} per dollar of care</small>
          </div>
        </div>

        <table className="pc-table">
          <thead>
            <tr>
              <th>Through the account</th>
              <th>A year</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Claims paid</td>
              <td>{money(r.claims)}</td>
            </tr>
            <tr>
              <td>Administrator&apos;s fee</td>
              <td>{money(r.fee)}</td>
            </tr>
            <tr>
              <td>
                {r.feeTaxLabel} on the fee
                {r.pstToConfirm && <small>provincial sales tax on the fee: to confirm</small>}
              </td>
              <td>{money(r.feeTax)}</td>
            </tr>
            {r.claimsSalesTax > 0 && (
              <tr>
                <td>Ontario&apos;s 8% retail sales tax on the claims</td>
                <td>{money(r.claimsSalesTax)}</td>
              </tr>
            )}
            {r.premiumTax > 0 && (
              <tr>
                <td>Ontario&apos;s 2% premium tax on claims and fee</td>
                <td>{money(r.premiumTax)}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td>The company spends</td>
              <td>{money(r.hsaCost)}</td>
            </tr>
          </tfoot>
        </table>

        <ul className="pc-notes">
          <li>
            Out of pay: to have {money(r.claims)} left after tax, the employee needs{" "}
            {money(r.payNeeded)} of pay, {money(r.payTax)} of it income tax. Payroll costs (CPP, EI)
            on that pay would add to it; they&apos;re left out.
          </li>
          <li>
            Both are the company&apos;s deductible expense, so its own tax rate doesn&apos;t change
            which costs less.
          </li>
          <li>
            Paying personally, some of the cost may come back as the medical expense tax credit.
            It&apos;s left out here.
          </li>
          <li>
            For an owner: the account is tax-free only when they&apos;re a real employee and it
            matches what an arm&apos;s-length employee in a similar role would get. An account for a
            sole owner who is the only employee may not qualify at all. Their accountant should
            confirm.
          </li>
          <li>Quebec isn&apos;t covered.</li>
        </ul>
        <div className="pc-acts">
          <button type="button" className="pc-ghost" onClick={() => window.print()}>
            Print
          </button>
        </div>
        <p className="pc-fine">
          An estimate from the figures you enter. Fees and their minimums vary by provider.
        </p>
      </section>
      {mounted &&
        createPortal(
          <a className="pc-dock" href="#pc-out">
            <span>{ahead ? "Account saves" : "Out of pay saves"}</span>
            <b>{money(Math.abs(r.saving))}</b>
          </a>,
          document.body,
        )}
    </div>
  );
}
