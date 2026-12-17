import type { Metadata } from "next";
import Link from "next/link";
import NetShell, { NET_OPERATOR, NET_PLACE } from "../NetShell";
import Glyph, { type Icon } from "../Glyph";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/about" },
  title: { absolute: "About · Reply All" },
  description: `Reply All is a place for Canada's group benefits and insurance trade, run by ${NET_OPERATOR} in ${NET_PLACE}.`,
};

// Pictures and icons (James 2026-12-06, "dial it up"): Reply All itself on its
// filming copy, where every firm and person is made up.
const WHO: { i: Icon; h: string; p: string }[] = [
  {
    i: "broker",
    h: "Brokers and advisors",
    p: "Independent or at a firm: your card, your floor, your clients' meetings.",
  },
  { i: "floor", h: "MGAs", p: "A floor where the advisors you work with already are." },
  {
    i: "shield",
    h: "Insurers",
    p: "Your team, your briefings, and the brokers who place with you.",
  },
  {
    i: "people",
    h: "Consultants and plan people",
    p: "HR, finance and everyone who works alongside the trade.",
  },
];
const HOW: { i: Icon; h: string; p: string }[] = [
  {
    i: "commons",
    h: "Everyone shares the Commons",
    p: "The open floor: the day's news, a renewal question answered, a Lounge to wander into.",
  },
  {
    i: "floor",
    h: "Each firm has its own floor",
    p: "Its own address, its own look and its own rooms, run its own way.",
  },
  {
    i: "card",
    h: "You come as yourself",
    p: "With a card that says what you do and where, confirmed by your firm.",
  },
];

export default function About() {
  return (
    <NetShell page="about">
      <p className="net-kicker">About</p>
      <h1>Everyone in the trade, in one building.</h1>
      <div className="ft-row is-narrow" style={{ marginTop: 10 }}>
        <div className="ft-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/replyall/shots/chat.webp"
            width={372}
            height={735}
            alt="The Commons' chat on Reply All: people from different firms talking about the day."
          />
        </div>
        <div>
          <p className="net-lead" style={{ marginTop: 0 }}>
            This business runs on email. Renewals, quotes, questions to underwriters, a colleague
            across town who&apos;s seen the same thing: all of it in threads that someone eventually
            replies all to. Reply All is the room those conversations were looking for.
          </p>
          <p className="net-note">Everyone in the pictures is made up.</p>
        </div>
      </div>

      <h2>Who it&apos;s for</h2>
      <div className="net-grid">
        {WHO.map((x) => (
          <div className="net-card ft-card" key={x.h}>
            <h3>
              <Glyph i={x.i} />
              {x.h}
            </h3>
            <p>{x.p}</p>
          </div>
        ))}
      </div>

      <h2>How it works</h2>
      <div className="net-grid">
        {HOW.map((x, n) => (
          <div className="net-card ft-card" key={x.h}>
            <h3>
              <Glyph i={x.i} />
              <span>
                <span className="ft-kick" style={{ display: "block", marginBottom: 2 }}>
                  {n + 1}
                </span>
                {x.h}
              </span>
            </h3>
            <p>{x.p}</p>
          </div>
        ))}
      </div>

      <h2>Who runs it</h2>
      <p>
        Reply All is run by <strong>{NET_OPERATOR}</strong> in {NET_PLACE}, the team that also makes
        Fathom, a renewal engine for benefits brokers. It was started by James Stirling, a working
        group benefits advisor.
      </p>
      <h2>About the name</h2>
      <p>
        Reply All is a working name. The people who use it help decide what it becomes, name
        included. If you have a view, <Link href="/contact">tell us</Link>.
      </p>
    </NetShell>
  );
}
