import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";
import Glyph, { type Icon } from "../Glyph";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/features" },
  title: { absolute: "Features · Reply All" },
  description:
    "What's in Reply All: the Commons, your firm's own floor, live rooms, your own office, the trade press wire, guest passes, renewal math and more.",
};

// James 2026-12-06: "How about on these pages we dial it up. Pretty bland,
// have some images, screenshots or icons". The pictures are Reply All itself,
// on its filming copy: every firm and person in them is made up (Ravelstone
// Benefits, Tom Haldane, the Commons' regulars). No real firm, carrier or
// publisher's picture is in any of them.

const PARTS: { h: string; p: string; i: Icon }[] = [
  {
    h: "The Commons",
    i: "commons",
    p: "The open floor for the trade. A Lounge for open talk, a Renewal Room for renewal questions, a Quiet Room for a word on the side, a live chat and a forum.",
  },
  {
    h: "Rooms that are live",
    i: "rooms",
    p: "Voice, video and screen sharing in any room, the moment you walk in. A door you can lock. Nothing is recorded by us.",
  },
  {
    h: "Your firm's own floor",
    i: "floor",
    p: "Your logo, your colours, your front-desk line and your rooms, at its own address. A setup checklist, a guided tour and Mate, a helper that knows the floor.",
  },
  {
    h: "Work, on your floor",
    i: "math",
    p: "The tools first, above the rooms: renewal math, a renewal appeal to the underwriter, a census made ready to quote, and the gap finder, which sizes what a group could add.",
  },
  {
    h: "Your own office",
    i: "office",
    p: "A room that's yours: a status, a door that's open, knock first or do not disturb, and decorated your way, down to the things on your shelf.",
  },
  {
    h: "The wire",
    i: "wire",
    p: "Canadian benefits and insurance trade press as it publishes, sorted by desk. Every story opens on the publisher's own page.",
  },
  {
    h: "Guest passes",
    i: "pass",
    p: "Everyone here has an account. A client coming to one meeting gets a pass instead: a link that ends when you say, and that you can take back. In a session for a client's staff, anyone can ask you for a call, and only the floor's owner and admins see who.",
  },
  {
    h: "Renewal math",
    i: "math",
    p: "A renewal checked line by line: health and dental from their claims, life, LTD and the rest as the carrier states them, and the plan weighted by premium.",
  },
  {
    h: "A forum on every floor",
    i: "forum",
    p: "Each floor's own forum beside its rooms and in them, and the Commons' for everyone. Read and write without leaving the room.",
  },
  {
    h: "Your card",
    i: "card",
    p: "What you do, your firm (with a tick once it has confirmed you), your credentials and a line about you, on the card people see when they find you.",
  },
  {
    h: "Make it yours",
    i: "look",
    p: "Colours, type, corners, textures, effects and size. Arrange your own sidebars and add links, a to-do list, a countdown, a picture, a video or a webpage.",
  },
  {
    h: "A window on your weather",
    i: "weather",
    p: "Behind everything, the sky where you are: clouds, rain or snow, day or night, from Environment Canada's current conditions.",
  },
  {
    h: "People",
    i: "people",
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

      <div className="ft-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/replyall/shots/floor-work.webp"
          width={1400}
          height={733}
          alt="A firm's floor on Reply All: its work tools, its front desk and rooms, its forum and its chat."
        />
      </div>
      <p className="ft-cap">
        A firm&apos;s own floor: work tools, front desk, rooms, forum and chat. Ravelstone Benefits
        is made up.
      </p>

      <div className="ft-row">
        <div className="ft-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/replyall/shots/office.webp"
            width={1400}
            height={560}
            alt="An office on Reply All with a corkboard wall, teddy bears floating by, and a shelf of little things beside its status."
          />
        </div>
        <div>
          <div className="ft-kick">Your own office</div>
          <h2>A room of your own, done up your way.</h2>
          <p>
            Set your status and your door: open, knock first, or do not disturb. Then decorate it: a
            wall, a colour, something moving behind it, and a shelf of things everyone who walks in
            can see.
          </p>
        </div>
      </div>

      <div className="ft-row is-flip">
        <div className="ft-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/replyall/shots/math.webp"
            width={670}
            height={563}
            alt="Reply All's renewal math: a health line worked from its claims, its loss ratio on a dial, and the plan's total change."
          />
        </div>
        <div>
          <div className="ft-kick">Renewal math</div>
          <h2>Check a renewal the way it was rated.</h2>
          <p>
            Health and dental from their own claims, less pooled claims, with the reserve, trend,
            target loss ratio and credibility. Life, LTD and the rest as the carrier states them,
            and the plan weighted by premium. Put in what the carrier asks and see how far above the
            check it sits.
          </p>
          <p className="net-note">
            A check, not a quote. The figures it opens with are a made-up group.
          </p>
        </div>
      </div>

      <div className="ft-row is-narrow">
        <div className="ft-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/replyall/shots/chat.webp"
            width={372}
            height={735}
            alt="The Commons' chat: brokers, insurers and plan people talking about the day."
          />
        </div>
        <div>
          <div className="ft-kick">The Commons</div>
          <h2>The whole trade, one floor.</h2>
          <p>
            Brokers, advisors, MGAs and insurers in one room: the day&apos;s news, a renewal
            question answered by someone who&apos;s seen it before, and a Lounge to wander into.
            Everyone here has an account, so you know who you&apos;re talking to.
          </p>
        </div>
      </div>

      <h2>Everything in it</h2>
      <div className="net-grid">
        {PARTS.map((x) => (
          <div className="net-card ft-card" key={x.h}>
            <h3>
              <Glyph i={x.i} />
              {x.h}
            </h3>
            <p>{x.p}</p>
          </div>
        ))}
      </div>

      <h2>And when a renewal needs more than a check</h2>
      <p>
        The same team makes Fathom, which reads a whole group renewal, checks the insurer&apos;s
        figures and builds the client deck. Reply All&apos;s renewal math is a check; Fathom is the
        full read.
      </p>
      <p>
        <Link href="/login?mode=register&next=%2Flobby%2Fcommons">Join free</Link>,{" "}
        <Link href="/firm">open your firm&apos;s floor</Link> or{" "}
        <Link href="/contact">ask us anything</Link>.
      </p>
    </NetShell>
  );
}
