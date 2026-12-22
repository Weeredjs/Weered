import type { Metadata } from "next";
import NetShell from "../NetShell";
import FirmBuilder from "./FirmBuilder";
import ReopenFloor from "./ReopenFloor";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/firm" },
  title: { absolute: "Open your firm's floor · Reply All" },
  description:
    "Your firm's own floor on Reply All, at its own address. $100 a month or $1,000 a year.",
};

const CSS = `
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .fm-has{list-style:none!important;margin:10px 0 14px!important;padding:0!important;display:flex;flex-direction:column;gap:8px}
.fm-has li{display:flex!important;gap:9px;font-size:15.5px!important;line-height:1.4!important}
.fm-has li:before{content:"✓";color:#EF9F27;font-weight:900}
`;

export default function Firm() {
  return (
    <NetShell page="firm">
      <style>{CSS}</style>
      <p className="net-kicker">Your firm&apos;s floor</p>
      <h1>Open your firm&apos;s floor.</h1>
      <ReopenFloor />
      <div className="net-card" style={{ borderColor: "rgba(239,159,39,.55)", margin: "0 0 22px" }}>
        <h3>This isn&apos;t free</h3>
        <p>
          A firm&apos;s floor is <strong>$100 a month</strong>, or <strong>$1,000 a year</strong>{" "}
          (two months free), in Canadian dollars. You pay at the end, through Stripe, and you can
          cancel it yourself at any time. Joining Reply All yourself stays free. Founding firms:
          enter your code at the end and your floor is free for its first year (then $1,000 a year
          if you keep it).
        </p>
      </div>
      <div className="ft-row" style={{ margin: "0 0 26px" }}>
        <div className="ft-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/replyall/shots/floor-work.webp"
            width={1400}
            height={733}
            alt="A firm's floor on Reply All: its work tools, front desk, rooms, forum and chat, in the firm's own colours."
          />
        </div>
        <div>
          <h2>What you get</h2>
          <ul className="fm-has">
            <li>Work tools, with the gap finder: what each of your groups could add, sized</li>
            <li>Your own address, your logo and your colours</li>
            <li>Rooms with voice, video and screen sharing</li>
            <li>Your people, joined by your email domain or your say-so</li>
            <li>Sessions for a client&apos;s staff, where anyone can quietly ask you for a call</li>
            <li>Guest passes for clients, and a page where they book time with you</li>
            <li>A public page about the firm that clients can find, off until you turn it on</li>
            <li>A forum of your own</li>
          </ul>
          <p className="net-note">Ravelstone Benefits, in the picture, is made up.</p>
        </div>
      </div>
      <FirmBuilder />
    </NetShell>
  );
}
