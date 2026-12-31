// Where a tapped alert about a message lands: the page opens with the
// conversation in front (the API's lib/messageSite.ts writes these addresses).
//   ?dm=<who it's from>     that conversation
//   ?dock=dms|crew          the group chats, or the crew's
// "DM from ..." only ever took people Home, to look for it (2026-12-22).
const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

export type DockLink = { dm: string } | { tab: "dms" | "crew" };

export function readDockLink(search: string): DockLink | null {
  const q = new URLSearchParams(search);
  const dm = q.get("dm") || "";
  if (/^[a-z0-9_-]{6,64}$/i.test(dm)) return { dm };
  const tab = q.get("dock");
  return tab === "dms" || tab === "crew" ? { tab } : null;
}

/** Opens it, and takes it out of the address so a refresh doesn't again. */
export async function followDockLink(search: string): Promise<void> {
  const to = readDockLink(search);
  if (!to) return;
  const u = new URL(window.location.href);
  u.searchParams.delete("dm");
  u.searchParams.delete("dock");
  window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  let detail: object = to;
  if ("dm" in to) {
    const who = await fetch(`${API}/profile/${encodeURIComponent(to.dm)}`, {
      credentials: "include",
    })
      .then((r) => r.json())
      .catch(() => null);
    detail = { mode: "dm", peer: { id: to.dm, name: who?.name || "Direct message" } };
  }
  window.dispatchEvent(new CustomEvent("weered:dock:open", { detail }));
}
