// replyall.group/sitemap.xml (the web middleware rewrites it here, 2026-12-05):
// Reply All's own public pages, never a floor (members only, link-only).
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

export function GET(req: Request) {
  if (new URL(req.url).searchParams.get("firm") === "1")
    return new Response("Not found", { status: 404 });
  const urls = PAGES.map(
    ([p, pri]) => `  <url><loc>https://replyall.group${p}</loc><priority>${pri}</priority></url>`,
  ).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
