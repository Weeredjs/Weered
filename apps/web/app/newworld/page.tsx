import { Metadata } from "next";
import Link from "next/link";
import MarketingHeader from "../../components/MarketingHeader";
import MoveInForm from "../../components/MoveInForm";
import { safeJsonLd } from "@/lib/jsonLd";

// Campaign page for New World: Aeternum companies (Battle Plan doc, target 2).
// The servers go dark on 2027-01-31. The pitch: a company that outlives its
// game is a crew, and Weered is a home that isn't tied to one game. The free
// year follows James's 2026-11-28 call for Gamer Launch refugees.

const TITLE = "New World Shutting Down? Keep Your Company Together | Weered";
const DESC =
  "New World: Aeternum's servers close on January 31, 2027. Weered gives your company a home that isn't tied to one game: rooms, voice, events and roles. We build it for you, free for a year.";
const URL = "https://weered.ca/newworld";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: URL },
  openGraph: {
    title: TITLE,
    description: DESC,
    url: URL,
    type: "website",
    siteName: "Weered",
    images: [{ url: "https://weered.ca/og", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESC,
    images: ["https://weered.ca/og"],
  },
};

const faqLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "We haven't picked our next game. Is it too early?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "No, that's the point. The lobby belongs to the company, not to a game. Run your scouting nights in it, try three games, and keep the same rooms and roles whichever one wins.",
      },
    },
    {
      "@type": "Question",
      name: "What does free for a year cover?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "The lobby built for your company, with its rooms, voice and video, events, forum and officer roles. No card needed. After the year it is month to month, or you leave with your member list.",
      },
    },
    {
      "@type": "Question",
      name: "Can we hold our last night in Aeternum there?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. Set the event for January 31, open a voice room and a watch room, and everyone who can't get in game can still be there.",
      },
    },
    {
      "@type": "Question",
      name: "Do we have to leave Discord?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "No. Plenty of groups keep their Discord and use Weered for events, voice nights and a home that has their name on it.",
      },
    },
    {
      "@type": "Question",
      name: "Where is Weered hosted?",
      acceptedAnswer: { "@type": "Answer", text: "Canada." },
    },
  ],
};

export default function NewWorldPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqLd) }} />
      <MarketingHeader ctaHref="#move-in" ctaLabel="Move us in" />

      <main className="mkt">
        <section className="mkt-hero">
          <div className="mkt-wrap">
            <span className="mkt-eyebrow">For New World companies</span>
            <h1 className="mkt-h1">
              Aeternum closes January 31.{" "}
              <span className="accent">Your company doesn&apos;t have to.</span>
            </h1>
            <p className="mkt-sub">
              A company that outlives its game is a crew. Weered is a home that isn&apos;t tied to
              one game: same people, same roles, same rooms, whatever you play next. Bring the
              company over before the lights go out, and hold your last night in Aeternum here. Free
              for a year for companies coming off New World.
            </p>
            <div className="mkt-cta-row">
              <a href="#move-in" className="mkt-cta-primary">
                Move my company in
              </a>
              <Link href="/lobby" className="mkt-cta-secondary">
                Look around first
              </Link>
            </div>
          </div>
        </section>

        <section className="mkt-section">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">What carries over</h2>
            <div className="mkt-grid-3">
              <div className="mkt-card">
                <h3>Your ranks</h3>
                <p>
                  Governor, consuls, officers, settlers. They become roles, with officer-only rooms
                  for the people who ran war nights.
                </p>
              </div>
              <div className="mkt-card">
                <h3>Your nights</h3>
                <p>
                  Events show in each member&apos;s own time zone, with the voice room attached.
                  Wars become raid nights, scouting nights, whatever comes next.
                </p>
              </div>
              <div className="mkt-card">
                <h3>Your name</h3>
                <p>
                  A lobby with the company&apos;s name and look, a forum for the long posts, and a
                  link you can hand to the people you&apos;d hate to lose track of.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mkt-section">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">The last night in Aeternum</h2>
            <p className="mkt-p">
              Plenty of companies are planning a send-off for the final day. Put it on the
              lobby&apos;s calendar, open a voice room for the people in game and a watch room for
              the people who can&apos;t get on, and the night has somewhere to happen. The morning
              after, the company is still there.
            </p>
          </div>
        </section>

        <section className="mkt-section" id="move-in">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">Move your company in</h2>
            <p className="mkt-p">
              Give us the name and the server. We build the lobby, then email you a link that makes
              you its owner. If it isn&apos;t for you, say so and we delete it.
            </p>
            <MoveInForm
              source="New World"
              groupWord="Company"
              gameHint="New World, NA East"
              noteHint="Where you're thinking of going next, your ranks, the send-off date"
              submitLabel="Build our lobby"
            />
          </div>
        </section>

        <section className="mkt-section">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">Common questions</h2>
            {faqLd.mainEntity.map((q) => (
              <div key={q.name}>
                <h3 className="mkt-h3">{q.name}</h3>
                <p className="mkt-p">{q.acceptedAnswer.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
