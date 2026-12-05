import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";

export const metadata: Metadata = {
  title: { absolute: "Tools · Reply All" },
  description: "Free tools for people in group benefits and insurance. No sign-in, nothing saved.",
};

// Reply All's free tools (2026-12-04). Only what's built is listed here.
const TOOLS = [
  {
    href: "/tools/quote",
    name: "Census room",
    what: "A new group's census ready to quote: Fathom's template or your own file, the group in figures (coverage, ages, salaries), what to fix, and the census back in Fathom's template.",
  },
  {
    href: "/tools/paycheque",
    name: "Paycheque calculator",
    what: "What a group plan does to one employee's pay: each line's premium, the province's tax on it, who pays what, the deduction each paycheque, and the taxable benefit.",
  },
  {
    href: "/tools/hsa",
    name: "HSA calculator",
    what: "A health spending account against paying the same care out of pay: the administrator's fee, its tax, the province's taxes on claims, and what the account saves.",
  },
];

export default function Tools() {
  return (
    <NetShell page="tools">
      <p className="net-kicker">Tools</p>
      <h1>Free tools for the trade.</h1>
      <p className="net-lead">
        For brokers, advisors and plan administrators. No sign-in, and nothing you type is saved or
        sent anywhere.
      </p>
      <div className="net-grid">
        {TOOLS.map((t) => (
          <Link key={t.href} href={t.href} className="net-card" style={{ textDecoration: "none" }}>
            <h3>{t.name} →</h3>
            <p>{t.what}</p>
          </Link>
        ))}
      </div>
    </NetShell>
  );
}
