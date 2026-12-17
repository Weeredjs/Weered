import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";
import Glyph, { type Icon } from "../Glyph";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/pricing" },
  title: { absolute: "Pricing · Reply All" },
  description:
    "Reply All is free to join. A firm's own floor is $100 a month or $1,000 a year; founding firms get their first year free.",
};

// Pictures and icons (James 2026-12-06, "dial it up"). The floor in the
// picture is Ravelstone Benefits, a made-up firm on the filming copy.
const PLANS: {
  i: Icon;
  h: string;
  price: string;
  unit?: string;
  has: string[];
  cta?: [string, string];
  main?: boolean;
}[] = [
  {
    i: "people",
    h: "Members",
    price: "Free",
    has: [
      "Your account and your card",
      "The Commons and every room",
      "The wire, the insurer desk, the renewal math",
      "Direct messages and your own look",
      "Your own office",
    ],
    cta: ["Join free", "/login?mode=register&next=%2Flobby%2Fcommons"],
  },
  {
    i: "floor",
    h: "A firm's floor",
    price: "$100",
    unit: "a month, or $1,000 a year",
    has: [
      "The gap finder: what each group could add, sized",
      "Your work tools on your own floor",
      "Your own address, branding and rooms",
      "Your people, confirmed by you",
      "A public page clients can find, if you want one",
      "Guest passes and a calendar",
      "A forum of your own",
    ],
    cta: ["Open yours", "/firm"],
    main: true,
  },
  {
    i: "check",
    h: "Founding firms",
    price: "Free",
    unit: "for the first year, with a founding code",
    has: [
      "Everything a floor has",
      "Then $1,000 a year if you keep it",
      "In return: tell us what to build next",
    ],
    cta: ["Ask about a code", "/contact"],
  },
  {
    i: "shield",
    h: "Insurers and MGAs",
    price: "Talk to us",
    has: ["A floor for your team", "Where advisors already are"],
    cta: ["Get in touch", "/contact"],
  },
];

const CSS = `
.pr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:18px}
.pr-card{display:flex;flex-direction:column;gap:10px;padding:18px;border-radius:12px;background:rgba(12,33,64,.7);border:1px solid rgba(255,255,255,.08)}
.pr-card.is-main{border-color:rgba(239,159,39,.6);box-shadow:0 0 0 1px rgba(239,159,39,.25),0 18px 40px rgba(0,0,0,.35)}
.pr-card h3{display:flex;align-items:center;gap:10px;margin:0;font-size:17px}
.pr-price{font-size:30px;font-weight:800;letter-spacing:-.01em;color:#fff;line-height:1.1}
.pr-unit{font-size:13px;color:rgba(233,238,245,.7);margin-top:-6px}
.pr-has{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-direction:column;gap:6px;flex:1}
.pr-has li{display:flex;gap:8px;font-size:14px;line-height:1.4;color:rgba(233,238,245,.9)}
.pr-has li:before{content:"✓";color:#EF9F27;font-weight:900}
.pr-go{align-self:flex-start;margin-top:4px;padding:8px 14px;border-radius:8px;font-weight:700;font-size:14px;text-decoration:none;border:1px solid rgba(239,159,39,.55);color:#F6C36A}
.pr-card.is-main .pr-go{background:#EF9F27;border-color:#EF9F27;color:#14121F}
`;

export default function Pricing() {
  return (
    <NetShell page="pricing">
      <style>{CSS}</style>
      <p className="net-kicker">Pricing</p>
      <h1>Free to walk in. Free to stay.</h1>
      <p className="net-lead">
        A network is only as good as who&apos;s in it, so joining costs nothing, now or later.
      </p>
      <div className="pr-grid">
        {PLANS.map((x) => (
          <div className={`pr-card${x.main ? " is-main" : ""}`} key={x.h}>
            <h3>
              <Glyph i={x.i} />
              {x.h}
            </h3>
            <div className="pr-price">{x.price}</div>
            {x.unit && <div className="pr-unit">{x.unit}</div>}
            <ul className="pr-has">
              {x.has.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
            {x.cta && (
              <Link className="pr-go" href={x.cta[1]}>
                {x.cta[0]}
              </Link>
            )}
          </div>
        ))}
      </div>

      <div className="ft-row" style={{ marginTop: 40 }}>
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
          <div className="ft-kick">What a floor gets you</div>
          <h2>Your firm&apos;s own place in the building.</h2>
          <p>
            Your colours and your rooms, at your own address. Your team joins by your email domain
            or your say-so, clients come in on a guest pass, and meetings go on your calendar.
          </p>
          <p className="net-note">Ravelstone Benefits, in the picture, is made up.</p>
        </div>
      </div>

      <h2>How paying works</h2>
      <p>
        You pay through Stripe at the end of opening your floor, in Canadian dollars. You can cancel
        it yourself, from your floor&apos;s front desk, and it stays open for what you&apos;ve paid.
        Founding firms keep the deal they joined on.
      </p>
    </NetShell>
  );
}
