import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../../NetShell";
import AppealWriter from "./AppealWriter";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/tools/appeal" },
  title: { absolute: "Renewal appeal · Reply All" },
  description:
    "Draft a broker's appeal of a group benefits renewal to the carrier's underwriter: the increases, the carrier's basis, your grounds. Free for members; nothing kept.",
};

export default function Appeal() {
  return (
    <NetShell page="tools">
      <p className="net-kicker">
        <Link href="/tools" style={{ color: "inherit", textDecoration: "none" }}>
          Tools
        </Link>{" "}
        · Renewal appeal
      </p>
      <h1>Appeal the renewal.</h1>
      <p className="net-lead">
        Put in the increases the carrier asked, its stated basis and your grounds, and get a letter
        to the underwriter that answers its numbers point by point, ready to edit and send.
      </p>
      <AppealWriter />
    </NetShell>
  );
}
