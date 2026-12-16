// replyall.group/robots.txt (the web middleware rewrites it here, 2026-12-05).
// Reply All's own public pages are open to search engines; the floors, rooms,
// people and sign-in pages are members' and stay out. A firm's subdomain
// (?firm=1) only forwards to its floor, so it says keep out entirely.
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const firm = new URL(req.url).searchParams.get("firm") === "1";
  const body = firm
    ? "User-agent: *\nDisallow: /\n"
    : [
        "User-agent: *",
        "Allow: /$",
        "Allow: /about",
        "Allow: /features",
        "Allow: /pricing",
        "Allow: /contact",
        "Allow: /tools",
        "Allow: /terms",
        "Allow: /privacy",
        "Allow: /guidelines",
        "Allow: /firm",
        // A firm's own public page, when its owner has turned it on.
        "Allow: /firms/",
        "Allow: /brand/",
        "Allow: /og/",
        // Every page in the sitemap, and the sitemap itself: Google wouldn't
        // fetch a sitemap the Disallow below covered (Daily Ops, 2026-12-08).
        "Allow: /help/",
        "Allow: /sitemap.xml",
        "Allow: /robots.txt",
        "Disallow: /",
        "",
        "Sitemap: https://replyall.group/sitemap.xml",
        "",
      ].join("\n");
  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
