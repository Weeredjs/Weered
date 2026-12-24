import { Metadata } from "next";
import Link from "next/link";
import MarketingHeader from "../../components/MarketingHeader";
import ExplorePlaces from "../../components/explore/ExplorePlaces";
import { explorePlaces, type ExploreLobby, type ExplorePlace } from "@/lib/explorePlaces";
import { sizedImage } from "@/lib/sizedImage";
import "./explore.css";

export const metadata: Metadata = {
  title: "Explore Weered | Lobbies, Guides & Comparisons",
  description:
    "Browse every Weered game lobby, LFG guide, and platform comparison. The full directory of communities and resources on weered.ca.",
  alternates: { canonical: "https://weered.ca/explore" },
};

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type LinkItem = { href: string; label: string; notPhone?: boolean };

async function getLobbies(): Promise<ExploreLobby[]> {
  try {
    // Two minutes, not an hour: a tile says how many people are there now.
    const res = await fetch(`${API}/lobbies`, { next: { revalidate: 120 } });
    const data = await res.json();
    return data?.ok && Array.isArray(data.lobbies) ? data.lobbies : [];
  } catch {
    return [];
  }
}

function guideLinks(): LinkItem[] {
  const g = require("../../data/lfg-guides.json")?.guides ?? [];
  return g.map((x: any) => ({
    href: `/lfg/${x.lobby_id}`,
    label: `Find a group: ${x.game_name || x.lobby_id}`,
  }));
}

function compareLinks(): LinkItem[] {
  const c = require("../../data/competitors.json")?.competitors ?? [];
  return c.map((x: any) => ({
    href: `/compare/weered-vs/${x.id}`,
    label: `Weered vs ${x.name || x.id}`,
  }));
}

/** The communities with a write-up long enough to be worth a page. */
function overviewLinks(lobbies: ExploreLobby[], places: ExplorePlace[]): LinkItem[] {
  const long = new Set(
    lobbies.filter((l) => String(l?.description || "").length >= 500).map((l) => l.id),
  );
  return places
    .filter((p) => long.has(p.id))
    .map((p) => ({ href: `/about/lobby/${encodeURIComponent(p.id)}`, label: `About ${p.name}` }));
}

const MORE: LinkItem[] = [
  { href: "/features", label: "What Weered does" },
  { href: "/forum", label: "Forum" },
  { href: "/desktop", label: "Desktop app" },
  { href: "/pricing", label: "Pricing" },
  { href: "/premium", label: "Premium" },
  { href: "/safety", label: "Safety" },
  { href: "/play/chess", label: "Play chess" },
  { href: "/play/fakeout", label: "FakeOut paper trading" },
  { href: "/play/path-of-exile", label: "Path of Exile" },
  { href: "/tournaments/destiny-2", label: "Destiny 2 tournaments" },
  { href: "/map", label: "Live map", notPhone: true },
];

function Links({ title, items }: { title: string; items: LinkItem[] }) {
  if (!items.length) return null;
  return (
    <section className="exp-links">
      <h2 className="exp-h2">{title}</h2>
      <ul>
        {items.map((i) => (
          <li key={i.href} className={i.notPhone ? "weered-not-phone" : undefined}>
            <Link href={i.href} prefetch={false}>
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function ExplorePage() {
  const lobbies = await getLobbies();
  const { square, places } = explorePlaces(lobbies);
  const compare: LinkItem[] = [
    { href: "/why-not-discord", label: "Why not Discord?" },
    { href: "/alternatives/discord", label: "Discord alternative" },
    ...compareLinks(),
    { href: "/compare", label: "All comparisons" },
  ];

  return (
    <>
      <MarketingHeader ctaHref="/lobby" ctaLabel="Open Weered" />
      <main className="exp">
        <div className="exp-wrap">
          <h1 className="exp-h1">Explore Weered</h1>
          <p className="exp-sub">
            Every community in town. Pick one and walk in, or build your own.
          </p>

          <div className="exp-doors">
            {square && (
              <Link href={square.href} prefetch={false} className="exp-door exp-door-square">
                {square.banner && (
                  <img src={sizedImage(square.banner, 640)} alt="" className="exp-tile-banner" />
                )}
                <span className="exp-door-name">{square.name}</span>
                <span className="exp-door-lead">{square.lead}</span>
                {square.here > 0 && <span className="exp-here">{square.here} here now</span>}
              </Link>
            )}
            <Link href="/login?mode=register&next=%2Flobby%2Fcreate" className="exp-door">
              <span className="exp-door-name">Build your own</span>
              <span className="exp-door-lead">
                Say what it&apos;s for and it&apos;s ready in seconds.
              </span>
            </Link>
          </div>

          <ExplorePlaces places={places} />

          <div className="exp-cols">
            <Links
              title="Find a group"
              items={[...guideLinks(), { href: "/lfg", label: "All group guides" }]}
            />
            <Links title="How Weered compares" items={compare} />
            <Links title="About each community" items={overviewLinks(lobbies, places)} />
            <Links title="More on Weered" items={MORE} />
          </div>
        </div>
      </main>
    </>
  );
}
