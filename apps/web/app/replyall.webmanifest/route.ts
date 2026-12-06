// Reply All as an app on a phone or a desktop (James 2026-12-05: "Ok sounds
// good on the PWA"). The site's own /manifest.json is Weered's; on Reply All's
// hosts the page points here instead (lib/networkHost.ts on the server,
// components/office/OfficeBrand.tsx in the browser). Installed from a floor
// (?floor=<id>), the app is named for that floor and opens on it, so a firm's
// people put their own floor on the home screen; installed anywhere else it
// opens on the Commons. The name comes from the lobby itself, never from the
// address, so a link can't install an app called anything it likes.
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const NAME = "Reply All";
const HOME = "/lobby/commons";
const FLOOR_ID = /^[a-z0-9][a-z0-9-]{0,63}$/i;

async function floorName(id: string): Promise<string | null> {
  try {
    const res = await fetch(`${API}/lobbies/${encodeURIComponent(id)}`, {
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const name = String((data?.lobby ?? data)?.name || "").trim();
    return name ? name.slice(0, 60) : null;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const floor = new URL(req.url).searchParams.get("floor") || "";
  const named = FLOOR_ID.test(floor) && floor !== "commons" ? await floorName(floor) : null;
  const start = named ? `/lobby/${floor}` : HOME;
  const manifest = {
    name: named ? `${named} · ${NAME}` : NAME,
    short_name: NAME,
    description: named
      ? `${named} on Reply All: rooms, chat and whoever's around.`
      : "The insurance professionals' network: rooms, chat and whoever's around.",
    id: start,
    scope: "/",
    start_url: start,
    display: "standalone",
    background_color: "#0a1d35",
    theme_color: "#0a1d35",
    orientation: "any",
    categories: ["business", "productivity", "social"],
    icons: [
      { src: "/brand/replyall/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/replyall/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/brand/replyall/maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/brand/replyall/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: {
      "content-type": "application/manifest+json; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
