import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../../NetShell";
import PaychequeCalc from "./PaychequeCalc";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/tools/paycheque" },
  title: { absolute: "Paycheque calculator · Reply All" },
  description:
    "What a group benefits plan does to an employee's paycheque: premiums, provincial tax, the deduction each pay and the taxable benefit. Free, no sign-in.",
};

export default function Paycheque() {
  return (
    <NetShell page="tools">
      <p className="net-kicker">
        <Link href="/tools" style={{ color: "inherit", textDecoration: "none" }}>
          Tools
        </Link>{" "}
        · Paycheque calculator
      </p>
      <h1>What the plan does to a paycheque.</h1>
      <p className="net-lead">
        Put in the plan&apos;s rates, the share the company pays and the employee&apos;s salary.
        Nothing you type leaves this page.
      </p>
      <PaychequeCalc />
    </NetShell>
  );
}
