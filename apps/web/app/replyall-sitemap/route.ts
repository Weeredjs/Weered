// replyall.group/sitemap.xml (the web middleware rewrites it here, 2026-12-05):
// Reply All's own public pages, and the firms' pages whose owners turned them
// on; never a floor (members only, link-only).
import { NET_TOOLS } from "@/lib/netPages";

export const dynamic = "force-dynamic";

const PAGES: Array<[string, string]> = [
  ["/", "1.0"],
  ["/about", "0.8"],
  ["/features", "0.8"],
  ["/tools", "0.7"],
  ...NET_TOOLS.map((t): [string, string] => [`/tools/${t}`, "0.6"]),
  ["/firm", "0.6"],
  ["/pricing", "0.6"],
  ["/help/floor", "0.5"],
  ["/contact", "0.5"],
  ["/guidelines", "0.3"],
  ["/terms", "0.3"],
  ["/privacy", "0.3"],
];

const API = process.env.WEERED_API_INTERNAL || "http://127.0.0.1:4000";

/** The firms' public pages that are on now; null when the API can't say. */
async function firmPages(): Promise<{ id: string; at: string }[] | null> {
  try {
    const r = await fetch(`${API}/office/pages`, { cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    return Array.isArray(j?.pages)
      ? j.pages.filter((p: any) => /^[A-Za-z0-9_-]{1,64}$/.test(String(p?.id)))
      : null;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("firm") === "1")
    return new Response("Not found", { status: 404 });
  const pages = await firmPages();
  // Search engines ask again later; a list without the firms was kept an hour.
  if (!pages)
    return new Response("Try again shortly", { status: 503, headers: { "retry-after": "120" } });
  const firms = pages.map((f) => {
    const day = /^\d{4}-\d\d-\d\d/.exec(String(f.at || ""))?.[0];
    return `  <url><loc>https://replyall.group/firms/${f.id}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}<priority>0.6</priority></url>`;
  });
  const urls = [
    ...PAGES.map(
      ([p, pri]) => `  <url><loc>https://replyall.group${p}</loc><priority>${pri}</priority></url>`,
    ),
    ...firms,
  ].join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
