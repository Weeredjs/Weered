import type { Metadata } from "next";
import NetShell from "../NetShell";
import FirmBuilder from "./FirmBuilder";

export const metadata: Metadata = {
  title: { absolute: "Open your firm's floor · Reply All" },
  description: "Your firm's own floor on Reply All, at its own address.",
};

export default function Firm() {
  return (
    <NetShell page="firm">
      <p className="net-kicker">Your firm&apos;s floor</p>
      <h1>Open your firm&apos;s floor.</h1>
      <div className="net-card" style={{ borderColor: "rgba(239,159,39,.55)", margin: "0 0 22px" }}>
        <h3>This isn&apos;t free</h3>
        <p>
          A firm&apos;s floor is a paid plan, monthly or yearly, in Canadian dollars. You see the
          price before you pay, at the end, through Stripe; to cancel, write to us and it&apos;s
          done. Joining Reply All yourself stays free. Founding firms: enter your code at the end
          and your floor is free.
        </p>
      </div>
      <FirmBuilder />
    </NetShell>
  );
}
