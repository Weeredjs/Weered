import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";

export const metadata: Metadata = {
  title: { absolute: "Features · Reply All" },
  description:
    "What's in Reply All: the Commons, your firm's own floor, live rooms, the trade press wire, insurer sign-in pages and more.",
};

const PARTS: { h: string; p: string }[] = [
  {
    h: "The Commons",
    p: "The open floor for the trade. A Lounge for open talk, a Renewal Room for renewal questions, a Quiet Room for a word on the side, a live chat and a forum.",
  },
  {
    h: "Rooms that are live",
    p: "Voice, video and screen sharing in any room, the moment you walk in. A door you can lock. Nothing is recorded by us.",
  },
  {
    h: "Your firm's own floor",
    p: "A lobby with your logo, your colours, your front-desk line and your rooms, at its own address. Built your way: it's a blank canvas.",
  },
  {
    h: "The wire",
    p: "Canadian benefits and insurance trade press as it publishes, sorted by desk: benefits, insurance, employers, advisors, regulators. Every story opens on the publisher's own page.",
  },
  {
    h: "Insurer desk",
    p: "The sign-in pages Canadian carriers give advisors, plan administrators and members, in one searchable list. Each link opens the insurer's own site.",
  },
  {
    h: "Renewal math",
    p: "A quick check of a renewal's headline: paid premium and claims, trend, target loss ratio, credibility and the manual rate change, blended. Example figures until you type your own.",
  },
  {
    h: "The building",
    p: "Who's in, which floors are lit, and a directory of every firm in the building.",
  },
  {
    h: "Your card",
    p: "What you do, your firm, your LinkedIn page and a status line, on the card people see when they find you.",
  },
  {
    h: "Make it yours",
    p: "Colours, type, corners, textures, effects and size. Arrange your own sidebars and add links, a to-do list, a renewal countdown, a banner, a picture, a video, a playlist or a webpage.",
  },
  {
    h: "A window on your weather",
    p: "Behind everything, the sky where you are: the clouds, the rain or snow, day or night, from Environment Canada's current conditions.",
  },
  {
    h: "People",
    p: "Direct messages, contacts, alerts for the rooms you care about, and a menu that keeps your firm, your places and where you've been.",
  },
];

export default function Features() {
  return (
    <NetShell page="features">
      <p className="net-kicker">Features</p>
      <h1>A room, not a reply-all chain.</h1>
      <p className="net-lead">
        Reply All is where Canada&apos;s group benefits and insurance people meet: brokers,
        advisors, MGAs, insurers and the people who work with them. Here&apos;s what&apos;s in it
        today.
      </p>
      <div className="net-grid">
        {PARTS.map((x) => (
          <div className="net-card" key={x.h}>
            <h3>{x.h}</h3>
            <p>{x.p}</p>
          </div>
        ))}
      </div>
      <h2>And when a renewal needs more than a quick check</h2>
      <p>
        The same team makes Fathom, which reads a whole group renewal, checks the insurer&apos;s
        figures and prices the market. Reply All&apos;s renewal math is a headline check; Fathom is
        the full read.
      </p>
      <p>
        <Link href="/lobby/commons">Walk into the Commons</Link> or{" "}
        <Link href="/contact">ask us anything</Link>.
      </p>
    </NetShell>
  );
}
