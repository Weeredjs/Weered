import { Metadata } from "next";
import LobbySeoSlab from "./LobbySeoSlab";
import SyncAuthedAttribute from "./SyncAuthedAttribute";
import RequireAuth from "../../../components/RequireAuth";
import { KnownLobbyName } from "./lobbyName";
import { safeJsonLd } from "@/lib/jsonLd";
import { NETWORK_ORIGIN, networkMetadata, onNetwork } from "@/lib/networkHost";
import { API_INTERNAL as API } from "@/lib/serverApi";

const SITE = "https://weered.ca";

// Every lobby page is public read-only: anon see the interactive app, not the
// SEO slab. PAID/approval/password lobbies self-gate their body via LobbyJoinGate.

const LOBBY_OG_OVERRIDES: Record<
  string,
  { ogImage: string; twitterImage?: string; description?: string; title?: string }
> = {
  windrose: {
    ogImage: `${SITE}/brand/lobbies/windrose-og-v3.png`,
    description:
      "The unofficial Windrose community hub. Live Steam player count, Kraken Express dispatches, crew finder, and Captain's Log. Build. Sail. Survive the storm.",
    title: "Windrose — unofficial community hub · Weered",
  },
  destiny2: {
    ogImage: `${SITE}/brand/lobbies/destiny2-og-v1.png`,
    description:
      "The unofficial Guardian hub. Verified-via-Bungie-API tournaments, race brackets for Pantheon 2.0, Trials and Crucible competitions, and Hall-of-Fame champion flair. Hosting community races into Shadow & Order (June 9, 2026). Find your fireteam.",
    title: "Destiny 2 community hub — Pantheon 2.0 races, verified tournaments · Weered",
  },
};

export async function generateMetadata(props: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const id = decodeURIComponent(params.id);
  let name = id;
  // The owner's Who can find it (api lib/discoverability.ts). Until the API has
  // said, it's kept out: a hidden lobby was offered to search engines whenever
  // the answer didn't come.
  let indexable = false;
  let description = `Join the ${id} community on Weered. Live rooms, real-time chat, and community presence.`;
  let own = "";

  try {
    const res = await fetch(`${API}/lobbies/${encodeURIComponent(id)}`, {
      next: { revalidate: 300 },
    });
    if (res.ok) {
      const data = await res.json();
      const lobby = data?.lobby ?? data;
      if (lobby?.name) name = lobby.name;
      if (lobby?.description) description = own = lobby.description;
      indexable = !!lobby && lobby.indexable !== false;
    }
  } catch {}

  // On Reply All's hosts the floor is Reply All's, in the tab and in a shared
  // link's card (lib/networkHost.ts).
  if (await onNetwork())
    return networkMetadata({
      title: name,
      description: own || `${name} on Reply All. Rooms, chat, and whoever's around.`,
      path: `/lobby/${encodeURIComponent(id)}`,
      image: `${NETWORK_ORIGIN}/og/lobby/${encodeURIComponent(id)}?brand=replyall`,
      imageAlt: `${name} on Reply All`,
      // Members only (James 2026-12-05): no floor is in a search engine.
      indexable: false,
      floor: id,
    });

  const override = LOBBY_OG_OVERRIDES[id];
  const title = override?.title ?? `${name} — Weered`;
  const ogDescription = override?.description ?? description;
  // Its own card (app/og/lobby/[id]); they all shared the site's generic one.
  const ogImage = override?.ogImage ?? `${SITE}/og/lobby/${encodeURIComponent(id)}`;
  const twitterImage = override?.twitterImage ?? ogImage;
  const url = `${SITE}/lobby/${encodeURIComponent(id)}`;

  return {
    title,
    description: ogDescription,
    openGraph: {
      title,
      description: ogDescription,
      url,
      type: "website",
      siteName: "Weered",
      images: [{ url: ogImage, width: 1200, height: 630, alt: `${name} on Weered` }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: ogDescription,
      images: [twitterImage],
    },
    alternates: { canonical: url },
    ...(indexable ? {} : { robots: { index: false, follow: false } }),
  };
}

async function fetchLobbyName(id: string): Promise<string> {
  try {
    const res = await fetch(`${API}/lobbies/${encodeURIComponent(id)}`, {
      next: { revalidate: 600 },
    });
    if (res.ok) {
      const data = await res.json();
      const lobby = data?.lobby ?? data;
      return lobby?.name || id;
    }
  } catch {}
  return id;
}

export default async function LobbyIdLayout(props: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;

  const { children } = props;

  const id = decodeURIComponent(params.id);
  const isPublicLaunch = true; // every lobby page is public read-only
  const name = await fetchLobbyName(id);
  // A Reply All floor is members only and kept out of search (Daily Ops for
  // James, 2026-12-05): no Weered trail in its page.
  const net = await onNetwork();
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE },
      { "@type": "ListItem", position: 2, name: "Lobbies", item: `${SITE}/lobby` },
      { "@type": "ListItem", position: 3, name, item: `${SITE}/lobby/${encodeURIComponent(id)}` },
    ],
  };
  return (
    <>
      {!net && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
        />
      )}
      <script
        dangerouslySetInnerHTML={{
          __html: `try{if(localStorage.getItem('weered_user'))document.documentElement.setAttribute('data-weered-authed','1');${
            isPublicLaunch
              ? `document.documentElement.setAttribute('data-weered-public-lobby','1');`
              : ""
          }}catch(e){}`,
        }}
      />
      <SyncAuthedAttribute />
      {/* Outside the gate: the gate draws a placeholder on the server, and
          this summary is what crawlers that don't run scripts read. */}
      <LobbySeoSlab lobbyId={id} />
      <KnownLobbyName id={id} name={name}>
        <RequireAuth>{children}</RequireAuth>
      </KnownLobbyName>
    </>
  );
}
