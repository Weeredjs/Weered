import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";

// Reply All's front page (Daily Ops for James, 2026-12-05): replyall.group/
// for anyone not signed in (the web middleware rewrites "/" here; members go
// straight to the Commons). Public under the accounts-only rule: it says what
// Reply All is and who it's for, and the way in is an account. The words are
// the ones on Reply All's LinkedIn page.
export const metadata: Metadata = {
  title: {
    absolute: "Reply All · The live network for Canada's group benefits and insurance trade",
  },
  description:
    "A live network for Canada's group benefits and insurance professionals: independent brokers, advisors, MGAs and the carriers who work with them. Free to join.",
  alternates: { canonical: "https://replyall.group/" },
  openGraph: { url: "https://replyall.group/" },
};

const CSS = `
.ra-home h1{font-size:clamp(30px,4.4vw,46px);line-height:1.08;margin:6px 0 14px}
.ra-home .net-lead{font-size:18px}
.ra-cta{display:flex;flex-wrap:wrap;gap:10px;margin:22px 0 8px}
.ra-cta a{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:9px;font-weight:700;font-size:16px;text-decoration:none}
.ra-cta .is-main{background:#EF9F27;color:#14121F;border:1px solid #EF9F27}
.ra-cta .is-alt{color:#E9EEF5;border:1px solid rgba(239,159,39,.4);background:rgba(10,29,53,.55)}
.ra-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin:26px 0 6px}
.ra-tile{padding:16px 16px 14px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(239,159,39,.18)}
.ra-tile h2{margin:0 0 6px;font-size:18px}
.ra-tile p{margin:0;font-size:15px;line-height:1.5}
.ra-small{margin-top:18px;font-size:14px;color:rgba(214,226,240,.8)}
.ra-tour{margin:22px 0 4px;max-width:900px}
.ra-tour video{display:block;width:100%;aspect-ratio:16/9;border-radius:12px;border:1px solid rgba(239,159,39,.28);background:#0a1d35;box-shadow:0 18px 50px rgba(0,0,0,.35)}
.ra-tour figcaption{margin-top:8px;font-size:14px;color:rgba(214,226,240,.8)}
`;

export default function ReplyAllHome() {
  return (
    <NetShell page="home">
      <style>{CSS}</style>
      <div className="ra-home">
        <p className="net-kicker">Reply All</p>
        <h1>The live network for Canada&apos;s group benefits and insurance professionals.</h1>
        <p className="net-lead">
          Independent brokers, advisors, MGAs and the carriers who work with them, in one place.
        </p>
        <div className="ra-cta">
          <Link className="is-main" href="/login?mode=register&next=%2Flobby%2Fcommons">
            Join free
          </Link>
          <Link className="is-alt" href="/login?next=%2Flobby%2Fcommons">
            Sign in
          </Link>
        </div>
        {/* The tour (James 2026-12-07: "Well this film. Probably somewhere there."):
            self-hosted, never a YouTube embed (no trackers on Reply All). It
            plays when someone presses play; nothing loads before then but
            the poster. The file lives on the droplet (public/media, not in git). */}
        <figure className="ra-tour">
          <video
            controls
            preload="none"
            playsInline
            poster="/media/replyall-tour-poster.jpg"
            aria-label="A 90-second tour of Reply All"
          >
            <source src="/media/replyall-tour-web.mp4" type="video/mp4" />
          </video>
          <figcaption>A 90-second tour. Invented people and firms.</figcaption>
        </figure>
        <div className="ra-tiles">
          <div className="ra-tile">
            <h2>Every firm gets its own office</h2>
            <p>
              With its name, its look, and rooms for the work that happens live: renewal reviews,
              training, case clinics, product briefings and client meetings.
            </p>
          </div>
          <div className="ra-tile">
            <h2>The Commons is the open floor</h2>
            <p>
              The day&apos;s benefits and insurance news, a renewal calculator, and whoever&apos;s
              around.
            </p>
          </div>
          <div className="ra-tile">
            <h2>Free to join</h2>
            <p>
              Everyone who uses it has an account. Guests come in only by a personal invite link.
            </p>
          </div>
        </div>
        <p className="ra-small">
          Built in Halifax, Nova Scotia. <Link href="/about">About Reply All</Link> ·{" "}
          <Link href="/features">Features</Link>
        </p>
      </div>
    </NetShell>
  );
}
