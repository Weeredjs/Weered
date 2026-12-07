// What a room's Browser tab opens for what someone typed (James 2026-12-07:
// "Can any sites even show up in the browser?" after "google" became
// https://google/ and the site couldn't be found).
//   a full address          → as typed (http or https)
//   example.com, a.b/c      → https://…
//   a bare word ("google")  → https://google.com
//   words with spaces       → a web search for them
export function toBrowserUrl(input: string): string {
  const t = String(input || "").trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return t;
  if (/\s/.test(t)) return `https://duckduckgo.com/?q=${encodeURIComponent(t)}`;
  const host = t.split(/[/?#]/)[0];
  if (host.includes(".") || /^localhost(:\d+)?$/i.test(host)) return `https://${t}`;
  if (/^[a-z0-9-]+$/i.test(host)) return `https://${host}.com${t.slice(host.length)}`;
  return `https://${t}`;
}
