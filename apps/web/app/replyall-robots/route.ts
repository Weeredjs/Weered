// replyall.group/robots.txt (the web middleware rewrites it here, 2026-12-05).
// Reply All's own public pages are for search engines; the floors, rooms, people
// and sign-in pages are members' and stay out. What keeps them out is the
// "noindex" on every one of them (middleware.ts), which a crawler has to be
// allowed to see: with the whole site disallowed here, the Weered pages Google
// had picked up from this name in its first days could never drop out
// (2026-12-17). Floors and rooms only ever answer with the sign-in page.
// A firm's subdomain (?firm=1) only forwards, so it says keep out entirely.
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const firm = new URL(req.url).searchParams.get("firm") === "1";
  const body = firm
    ? "User-agent: *\nDisallow: /\n"
    : [
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "Disallow: /downloads/",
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
