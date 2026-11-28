import { Metadata } from "next";
import Link from "next/link";
import MarketingHeader from "../../components/MarketingHeader";
import MoveInForm from "../../components/MoveInForm";
import { safeJsonLd } from "@/lib/jsonLd";

// Campaign page for gaming-community admins unhappy that Discord now publishes
// Discoverable Servers as web pages with AI summaries (from 2026-11-16) and
// opens selected public messages to search engines (from mid-December).
// Battle Plan doc, target 4: a complement to Discord, not a replacement pitch.
// Claims here are kept to what Weered actually does: chat rooms are not
// published as pages; rooms can be members-only (Room.minLevel, fails closed);
// the owner picks who can find the lobby (api lib/discoverability.ts): public,
// on Weered only (noindex on the lobby and its forum threads), or link only.

const TITLE = "The Back Room Google Can't Read | Weered";
const DESC =
  "Discord is putting big public servers on the web, with AI summaries. Keep your Discord, and run the private rooms and game nights on Weered: hosted in Canada, chat never published as web pages.";
const URL = "https://weered.ca/private";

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
      name: "Do we have to leave Discord?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "No. Keep the server you have. Use Weered for the rooms you'd rather keep in the room: officer chat, game nights, the regulars.",
      },
    },
    {
      "@type": "Question",
      name: "Is anything on Weered public?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "You decide. Each lobby is public, on Weered only, or link only. On Weered only keeps search engines out of the lobby and its forum threads; link only takes it off every list as well. Chat rooms are never published as web pages either way.",
      },
    },
    {
      "@type": "Question",
      name: "Can we lock rooms to members?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. A room can be set so only lobby members at a level you choose can join it, voice included. Anyone else is turned away.",
      },
    },
    {
      "@type": "Question",
      name: "Where is Weered hosted?",
      acceptedAnswer: { "@type": "Answer", text: "Canada." },
    },
    {
      "@type": "Question",
      name: "What does it cost?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Using Weered and running your own lobby is free. Having us build one for you is priced by community size; ask and we'll tell you.",
      },
    },
  ],
};

export default function PrivatePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqLd) }} />
      <MarketingHeader ctaHref="#move-in" ctaLabel="Set one up" />

      <main className="mkt">
        <section className="mkt-hero">
          <div className="mkt-wrap">
            <span className="mkt-eyebrow">For community admins</span>
            <h1 className="mkt-h1">
              The back room <span className="accent">Google can&apos;t read.</span>
            </h1>
            <p className="mkt-sub">
              Discord is giving big public servers their own web pages, with AI-written summaries,
              and opening some public messages to search engines. You can switch it off, but your
              members were never asked. Keep your Discord. Run the game nights and the private rooms
              here: hosted in Canada, never published, never summarised.
            </p>
            <div className="mkt-cta-row">
              <a href="#move-in" className="mkt-cta-primary">
                Set up our back room
              </a>
              <Link href="/lobby" className="mkt-cta-secondary">
                Look around first
              </Link>
            </div>
          </div>
        </section>

        <section className="mkt-section">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">What stays in the room</h2>
            <div className="mkt-grid-3">
              <div className="mkt-card">
                <h3>Chat isn&apos;t a web page</h3>
                <p>
                  Weered never turns your rooms into pages for search engines, and never writes
                  public summaries of them.
                </p>
              </div>
              <div className="mkt-card">
                <h3>Members-only rooms</h3>
                <p>
                  Lock a room, voice included, to members at the level you choose. Anyone else
                  can&apos;t get in.
                </p>
              </div>
              <div className="mkt-card">
                <h3>You choose who finds it</h3>
                <p>
                  Public, on Weered only, or link only. On Weered only keeps Google out of the lobby
                  and its forum threads; link only takes it off every list.
                </p>
              </div>
            </div>
            <div className="mkt-callout">
              <strong>Featured lobbies stay public.</strong> Everything else is your call, and you
              can change it any time from the lobby&apos;s Front door settings.
            </div>
          </div>
        </section>

        <section className="mkt-section" id="move-in">
          <div className="mkt-wrap">
            <h2 className="mkt-h2">Set up your back room</h2>
            <p className="mkt-p">
              Tell us the community and the game. We set up the lobby and email you a link that
              makes you its owner.
            </p>
            <MoveInForm
              source="Private back room"
              groupWord="Community"
              gameHint="What you play"
              noteHint="Which rooms you'd move: officers, regulars, game nights"
              submitLabel="Set it up"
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
