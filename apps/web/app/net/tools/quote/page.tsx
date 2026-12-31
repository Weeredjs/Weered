import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../../NetShell";
import CensusRoom from "./CensusRoom";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/tools/quote" },
  title: { absolute: "Census room · Reply All" },
  description:
    "Get a new group's census ready to quote: Fathom's template or your own file, the group in figures, and what to fix. Free, nothing sent anywhere.",
};

export default function Quote() {
  return (
    <NetShell page="tools">
      <p className="net-kicker">
        <Link href="/tools" style={{ color: "inherit", textDecoration: "none" }}>
          Tools
        </Link>{" "}
        · Census room
      </p>
      <h1>A new group&apos;s census, ready to quote.</h1>
      <p className="net-lead">
        Start from Fathom&apos;s template or the file you were sent. See the group in figures, catch
        what&apos;s missing, and take it to Fathom in its template. The file never leaves your
        browser.
      </p>
      <CensusRoom />
    </NetShell>
  );
}
