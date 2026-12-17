import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../../NetShell";
import RenewalTools from "@/components/office/RenewalTools";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/tools/renewal" },
  title: { absolute: "Renewal math · Reply All" },
  description:
    "Check a group renewal line by line: health and dental from their claims, the rest as the carrier states them, and the increase in dollars. Free, nothing kept.",
};

export default function Renewal() {
  return (
    <NetShell page="tools">
      <p className="net-kicker">
        <Link href="/tools" style={{ color: "inherit", textDecoration: "none" }}>
          Tools
        </Link>{" "}
        · Renewal math
      </p>
      <h1>Is the increase what the claims call for?</h1>
      <p className="net-lead">
        Type in the renewal&apos;s figures. Each line is worked out as you go, then the whole plan,
        then what it means in dollars. The figures it opens with are an example.
      </p>
      <div style={{ maxWidth: 620 }}>
        <RenewalTools />
      </div>
    </NetShell>
  );
}
