import type { Metadata } from "next";
import NetShell from "../NetShell";
import FirmBuilder from "./FirmBuilder";

export const metadata: Metadata = {
  title: { absolute: "Open your firm's floor · Reply All" },
  description:
    "Your firm's own floor on Reply All, at its own address. $100 a month or $1,000 a year.",
};

export default function Firm() {
  return (
    <NetShell page="firm">
      <p className="net-kicker">Your firm&apos;s floor</p>
      <h1>Open your firm&apos;s floor.</h1>
      <div className="net-card" style={{ borderColor: "rgba(239,159,39,.55)", margin: "0 0 22px" }}>
        <h3>This isn&apos;t free</h3>
        <p>
          A firm&apos;s floor is <strong>$100 a month</strong>, or <strong>$1,000 a year</strong>{" "}
          (two months free), in Canadian dollars. You pay at the end, through Stripe; to cancel,
          write to us and it&apos;s done. Joining Reply All yourself stays free. Founding firms:
          enter your code at the end and your floor is free for its first year (then $1,000 a year
          if you keep it).
        </p>
      </div>
      <FirmBuilder />
    </NetShell>
  );
}
