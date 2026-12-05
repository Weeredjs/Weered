import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../../NetShell";
import AppealWriter from "./AppealWriter";

export const metadata: Metadata = {
  title: { absolute: "Appeal letter · Reply All" },
  description:
    "Draft an appeal of a declined disability, drug, health or dental claim to a Canadian group insurer. Free for members; nothing kept.",
};

export default function Appeal() {
  return (
    <NetShell page="tools">
      <p className="net-kicker">
        <Link href="/tools" style={{ color: "inherit", textDecoration: "none" }}>
          Tools
        </Link>{" "}
        · Appeal letter
      </p>
      <h1>An appeal letter, drafted.</h1>
      <p className="net-lead">
        A declined disability, drug, health or dental claim: put in what the insurer said and why
        it&apos;s wrong, and get a firm, factual letter that answers it point by point, ready to
        edit and send.
      </p>
      <AppealWriter />
    </NetShell>
  );
}
