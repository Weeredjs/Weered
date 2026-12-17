import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../../NetShell";
import HsaCalc from "./HsaCalc";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/tools/hsa" },
  title: { absolute: "HSA calculator · Reply All" },
  description:
    "A health spending account against paying the same care out of pay: the fee, its tax, the province's taxes and what it saves. Free, no sign-in.",
};

export default function Hsa() {
  return (
    <NetShell page="tools">
      <p className="net-kicker">
        <Link href="/tools" style={{ color: "inherit", textDecoration: "none" }}>
          Tools
        </Link>{" "}
        · HSA calculator
      </p>
      <h1>A health spending account, or pay?</h1>
      <p className="net-lead">
        What a year of health and dental costs takes through a health spending account, against the
        pay it would take to cover them after tax. Nothing you type leaves this page.
      </p>
      <HsaCalc />
    </NetShell>
  );
}
