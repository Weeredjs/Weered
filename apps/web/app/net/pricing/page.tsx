import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";

export const metadata: Metadata = {
  title: { absolute: "Pricing · Reply All" },
  description:
    "Reply All is free to join. Founding firms get their own floor free while we build it together.",
};

export default function Pricing() {
  return (
    <NetShell page="pricing">
      <p className="net-kicker">Pricing</p>
      <h1>Free to walk in. Free to stay.</h1>
      <p className="net-lead">
        A network is only as good as who&apos;s in it, so joining costs nothing, now or later.
      </p>
      <div className="net-grid">
        <div className="net-card">
          <h3>Members</h3>
          <p>
            <strong>Free.</strong> An account, your card, the Commons, every room, the wire, the
            insurer desk, the renewal math, direct messages and your own look.
          </p>
        </div>
        <div className="net-card">
          <h3>Founding firms</h3>
          <p>
            <strong>Free while we build it together.</strong> Your firm&apos;s own floor at its own
            address, your branding, your rooms. In return, tell us what to build next.
          </p>
        </div>
        <div className="net-card">
          <h3>Insurers and MGAs</h3>
          <p>
            <strong>Talk to us.</strong> A floor for your team where advisors already are.
          </p>
        </div>
      </div>
      <h2>If firm floors ever cost something</h2>
      <p>
        We&apos;ll say what and when, well before anything is charged, and nothing is billed without
        you agreeing to it first. Founding firms keep the deal they joined on.
      </p>
      <p>
        <Link href="/contact">Ask about a floor for your firm</Link>.
      </p>
    </NetShell>
  );
}
