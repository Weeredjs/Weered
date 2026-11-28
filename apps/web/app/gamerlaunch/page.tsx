import { Metadata } from "next";
import Link from "next/link";
import MarketingHeader from "../../components/MarketingHeader";
import MoveInForm from "../../components/MoveInForm";
import { safeJsonLd } from "@/lib/jsonLd";

// Campaign page for guilds whose Gamer Launch / Guild Launch site went offline
// on 2026-10-31 (Battle Plan doc, target 1). James 2026-11-28: guilds coming
// off Gamer Launch get Weered free for a year. Facts on the closure are from
// the Guild Order and Guildi write-ups cited in the doc. Do not claim roster
// sync from the game until that module ships.

const TITLE = "Gamer Launch Alternative: a New Home for Your Guild | Weered";
const DESC =
  "Gamer Launch closed on October 31, 2026. Weered gives your guild a live home: rooms, voice, events, a forum and officer roles. We build it for you, free for a year.";
const URL = "https://weered.ca/gamerlaunch";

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
      name: "What does free for a year cover?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Everything we set up for your guild: the lobby built for you, its rooms, voice and video, events, the forum, and officer roles. No card needed. After the year it is month to month, or you leave with your member list.",
      },
    },
    {
      "@type": "Question",
      name: "Can you bring back our old Gamer Launch site?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "No. Gamer Launch said no more backups or exports would be provided, and the sites went offline on October 31. If your officers saved anything (roster, rules, raid times), send it and we will build it in. What carries across is how your guild runs, not the old posts.",
      },
    },
    {
      "@type": "Question",
      name: "Is there a forum?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. Your lobby has its own forum threads alongside live chat and voice rooms, so announcements, applications and loot rules have somewhere to live.",
      },
    },
    {
      "@type": "Question",
      name: "Do members need a special account?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "One free Weered account works in every lobby. Nothing to download; it runs in the browser.",
      },
    },
    {
      "@type": "Question",
      name: "Where is Weered hosted?",
      acceptedAnswer: { "@type": "Answer", text: "Canada." },
    },
  ],
};

const HAD: [string, string][] = [
  ["Guild forums", "Forum threads inside your lobby"],
  ["News and announcements page", "A lobby front page your officers lay out, plus pinned threads"],
  ["Raid and event calendar", "Events with times shown in each member's own time zone"],
  ["Roster and ranks", "Roles your officers control, with officer-only rooms"],
  ["Ventrilo, TeamSpeak or Discord on the side", "Voice and video rooms built in, no extra app"],
  ["A site that could be switched off", "Hosted in Canada, and your member list is yours to take"],
];

export default function GamerLaunchPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqLd) }} />
      <MarketingHeader ctaHref="#move-in" ctaLabel="Move us in" />

      <main className="mkt">
        <section className="mkt-hero">
          <div className="mkt-wrap">
            <span className="mkt-eyebrow">For Gamer Launch guilds</span>
            <h1 className="mkt-h1">
              Gamer Launch closed. <span className="accent">Your guild didn&apos;t.</span>
            </h1>
            <p className="mkt-sub">
              Twenty years of guild sites went offline on October 31, with no export. Weered gives
              your guild a live home: rooms, voice, events, a forum, and roles your officers
              control. Tell us your guild&apos;s name and game and we&apos;ll have it standing,
              usually the same day. Free for a year for guilds coming off Gamer Launch.
            </p>
            <div className="mkt-cta-row">
              <a href="#move-in" className="mkt-cta-primary">
                Move my guild in
              </a>
              <Link href="/lobby" className="mkt-cta-secondary">
                Look around first
              </Link>
            </div>
          </div>
        </section>

        <section className="mkt-section">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">What you had, and where it lives now</h2>
            <div className="mkt-table-wrap">
              <table className="mkt-table">
                <thead>
                  <tr>
                    <th scope="col">On Gamer Launch</th>
                    <th scope="col">On Weered</th>
                  </tr>
                </thead>
                <tbody>
                  {HAD.map(([had, got]) => (
                    <tr key={had}>
                      <td>{had}</td>
                      <td>{got}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="mkt-section">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">The part a website never did</h2>
            <div className="mkt-grid-3">
              <div className="mkt-card">
                <h3>Raid night in one place</h3>
                <p>
                  The event, the voice room and the people in it, on one screen. Members see who is
                  already on before they log in to the game.
                </p>
              </div>
              <div className="mkt-card">
                <h3>Officers run it</h3>
                <p>
                  Ranks become roles. Officer rooms stay officer-only. Recruits get a door, members
                  get the house.
                </p>
              </div>
              <div className="mkt-card">
                <h3>Not tied to one game</h3>
                <p>
                  EverQuest 2 tonight, something new next year. The guild keeps the same home
                  whatever you play.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mkt-section" id="move-in">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">Move your guild in</h2>
            <p className="mkt-p">
              Give us the name and the game. We build the lobby, then email you a link that makes
              you its owner. If it isn&apos;t for you, say so and we delete it.
            </p>
            <MoveInForm
              source="Gamer Launch"
              groupWord="Guild"
              gameHint="EverQuest 2, Maj'Dul"
              noteHint="Raid nights, ranks, anything you saved from the old site"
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
