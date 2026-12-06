import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";

export const metadata: Metadata = {
  title: { absolute: "Features · Reply All" },
  description:
    "What's in Reply All: the Commons, your firm's own floor, live rooms, your own office, the trade press wire, guest passes, renewal math and more.",
};

// James 2026-12-06: "How about on these pages we dial it up. Pretty bland,
// have some images, screenshots or icons". The pictures are Reply All itself,
// on its filming copy: every firm and person in them is made up (Ravelstone
// Benefits, Tom Haldane, the Commons' regulars). No real firm, carrier or
// publisher's picture is in any of them.

type Icon =
  | "commons"
  | "rooms"
  | "floor"
  | "office"
  | "wire"
  | "pass"
  | "math"
  | "forum"
  | "card"
  | "look"
  | "weather"
  | "people";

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
    p: "Everyone here has an account. A client coming to one meeting gets a pass instead: a link that ends when you say, and that you can take back.",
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

/** Line icons, drawn here (no icon set, no picture from anyone else). */
function Glyph({ i }: { i: Icon }) {
  const d: Record<Icon, React.ReactNode> = {
    commons: <path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6" />,
    rooms: (
      <>
        <rect x="3" y="6" width="13" height="12" rx="2" />
        <path d="M16 10l5-3v10l-5-3" />
      </>
    ),
    floor: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h3M13 7h3M8 11h3M13 11h3M10 21v-4h4v4" />
      </>
    ),
    office: (
      <>
        <path d="M4 20V6a2 2 0 012-2h12a2 2 0 012 2v14" />
        <path d="M3 20h18M14 12h.01" />
      </>
    ),
    wire: <path d="M4 18c3-6 5-6 8 0s5 6 8 0M4 10c3-6 5-6 8 0s5 6 8 0" />,
    pass: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M8 6v12M12 10h5M12 14h3" />
      </>
    ),
    math: (
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </>
    ),
    forum: <path d="M4 5h16v10H9l-5 4zM8 9h8M8 12h5" />,
    card: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="9" cy="11" r="2.5" />
        <path d="M6 16c1-2 5-2 6 0M15 10h3M15 13h3" />
      </>
    ),
    look: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4a8 8 0 000 16c1 0 1.5-1 1-2s0-2 1.5-2H17a3 3 0 003-3" />
        <circle cx="8.5" cy="10" r="1" />
        <circle cx="12" cy="7.5" r="1" />
      </>
    ),
    weather: (
      <path d="M7 17h10a4 4 0 00.5-8A6 6 0 006 10a3.5 3.5 0 001 7zM8 20l-1 2M12 20l-1 2M16 20l-1 2" />
    ),
    people: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20c1-4 11-4 12 0M16 5a3 3 0 010 6M18 15c2 1 3 3 3 5" />
      </>
    ),
  };
  return (
    <svg
      className="ft-ico"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {d[i]}
    </svg>
  );
}

const CSS = `
.ft-hero{margin:22px 0 8px;border-radius:14px;overflow:hidden;border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.45)}
.ft-hero img{display:block;width:100%;height:auto}
.ft-cap{margin:0 0 26px;font-size:13px;color:rgba(233,238,245,.6)}
.ft-row{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:28px;align-items:center;margin:34px 0}
.ft-row.is-flip{grid-template-columns:minmax(0,1fr) minmax(0,1.25fr)}
.ft-row.is-flip .ft-shot{order:2}
.ft-row.is-narrow{grid-template-columns:minmax(0,.7fr) minmax(0,1.3fr)}
.ft-shot{border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.1);box-shadow:0 18px 44px rgba(0,0,0,.4)}
.ft-shot img{display:block;width:100%;height:auto}
.ft-row h2{margin:0 0 8px}
.ft-row p{margin:0 0 8px}
.ft-kick{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#F6C36A;font-weight:700;margin-bottom:6px}
@media (max-width:820px){.ft-row,.ft-row.is-flip,.ft-row.is-narrow{grid-template-columns:1fr}.ft-row.is-flip .ft-shot{order:0}}
.ft-card{display:flex;flex-direction:column;gap:6px}
.ft-card h3{display:flex;align-items:center;gap:10px;margin:0}
.ft-ico{width:30px;height:30px;flex:0 0 30px;padding:5px;box-sizing:border-box;border-radius:9px;color:#F6C36A;background:rgba(239,159,39,.12);border:1px solid rgba(239,159,39,.3)}
`;

export default function Features() {
  return (
    <NetShell page="features">
      <style>{CSS}</style>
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
          src="/brand/replyall/shots/floor.webp"
          width={1400}
          height={733}
          alt="A firm's floor on Reply All: its front desk and setup checklist, its rooms, its forum and its chat."
        />
      </div>
      <p className="ft-cap">
        A firm&apos;s own floor: front desk, rooms, forum and chat. Ravelstone Benefits is made up.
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
