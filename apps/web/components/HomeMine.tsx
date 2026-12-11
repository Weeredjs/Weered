"use client";

// Home for someone who has joined communities (r/weered review, 2026-12-10):
// "a panel showing the most recent announcements made in the lobbies that
// you're currently in, in order of most recent. Another panel could list
// currently active rooms in any lobbies you're in." Both come from one call
// (api GET /me/home). The build card is for newcomers (NewcomerOnly): no
// community yet, or an account in its first two weeks, joined or not.
import Link from "next/link";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Announcement = {
  id: string;
  title: string;
  lobbyId: string;
  lobbyName: string;
  logoUrl: string | null;
  authorName: string;
  createdAt: string;
};
type LiveRoom = {
  roomId: string;
  name: string;
  lobbyId: string;
  lobbyName: string;
  accent: string | null;
  count: number;
  names: string[];
  locked: boolean;
};
type MeHome = {
  member: boolean;
  /** No community yet, or an account under two weeks old. */
  newcomer: boolean;
  announcements: Announcement[];
  live: LiveRoom[];
};

// One fetch for both panels, refreshed every minute while Home is open.
let cache: { at: number; data: MeHome | null; p: Promise<MeHome | null> | null } = {
  at: 0,
  data: null,
  p: null,
};
function load(): Promise<MeHome | null> {
  if (cache.p) return cache.p;
  cache.p = fetch(`${API}/me/home`, { credentials: "include", cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) =>
      j?.ok
        ? {
            member: !!j.member,
            newcomer: j.newcomer === undefined ? !j.member : !!j.newcomer,
            announcements: Array.isArray(j.announcements) ? j.announcements : [],
            live: Array.isArray(j.live) ? j.live : [],
          }
        : null,
    )
    .catch(() => null)
    .then((d) => {
      cache = { at: Date.now(), data: d, p: null };
      return d;
    });
  return cache.p;
}

export function useMeHome(): MeHome | null {
  const [data, setData] = useState<MeHome | null>(cache.data);
  useEffect(() => {
    let live = true;
    const go = () => void load().then((d) => live && setData(d));
    if (!cache.data || Date.now() - cache.at > 30_000) go();
    const t = setInterval(go, 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  return data;
}

/** Only for a newcomer (the build card): no community yet, or an account in
 *  its first two weeks, so joining one in minute three doesn't take it away. */
export function NewcomerOnly({ children }: { children: React.ReactNode }) {
  const d = useMeHome();
  if (d && !d.newcomer) return null;
  return <>{children}</>;
}

const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
};

const box: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "9px 12px",
  background: "rgba(255,255,255,.02)",
  border: "1px solid rgba(255,255,255,.06)",
  borderRadius: 2,
  textDecoration: "none",
  color: "inherit",
};

function Head({ icon, label, count }: { icon: string; label: string; count?: number }) {
  return (
    <div
      className="home-section-head"
      style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}
    >
      <span className="home-section-icon" style={{ fontSize: 14 }}>
        {icon}
      </span>
      <span className="home-section-label" style={{ fontWeight: 800, fontSize: 13 }}>
        {label}
      </span>
      {count ? (
        <span
          style={{
            fontSize: 10,
            fontFamily: "monospace",
            color: "rgba(255,255,255,.3)",
            background: "rgba(255,255,255,.05)",
            border: "1px solid rgba(255,255,255,.07)",
            borderRadius: 2,
            padding: "1px 8px",
          }}
        >
          {count}
        </span>
      ) : null}
    </div>
  );
}

/** Announcements from the communities you're in, newest first. With other
 *  things on Home (the chat, the carousel) an empty panel keeps out of the
 *  way; alone on a Home it says there's nothing new, so Home is never blank. */
export function HomeAnnouncements({ hideEmpty = false }: { hideEmpty?: boolean }) {
  const d = useMeHome();
  if (!d?.member) return null;
  if (hideEmpty && !d.announcements.length) return null;
  return (
    <div className="home-mine" style={{ marginTop: 20 }}>
      <Head icon="📣" label="Announcements from your communities" count={d.announcements.length} />
      {d.announcements.length === 0 ? (
        <div style={{ fontSize: 12.5, color: "rgba(255,255,255,.45)", padding: "4px 2px" }}>
          Nothing announced lately in the communities you&apos;re in.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {d.announcements.map((a) => (
            <Link
              key={a.id}
              href={`/forum/${encodeURIComponent(a.id)}`}
              className="home-recent-row"
              style={box}
            >
              {a.logoUrl ? (
                <img
                  src={a.logoUrl}
                  alt=""
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 2,
                    objectFit: "contain",
                    background: "rgba(0,0,0,.3)",
                    flexShrink: 0,
                  }}
                />
              ) : (
                <span
                  style={{
                    width: 30,
                    height: 30,
                    flexShrink: 0,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 15,
                  }}
                >
                  📣
                </span>
              )}
              <span style={{ minWidth: 0, flex: 1 }}>
                <span
                  style={{
                    display: "block",
                    fontWeight: 700,
                    fontSize: 13.5,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {a.title}
                </span>
                <span style={{ display: "block", fontSize: 11.5, color: "rgba(255,255,255,.45)" }}>
                  {a.lobbyName}
                  {a.authorName ? ` · ${a.authorName}` : ""} · {ago(a.createdAt)}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Rooms with people in them now, in the communities you're in (empty: as above). */
export function HomeLiveRooms({ hideEmpty = false }: { hideEmpty?: boolean }) {
  const d = useMeHome();
  if (!d?.member) return null;
  if (hideEmpty && !d.live.length) return null;
  return (
    <div className="home-mine" style={{ marginTop: 20 }}>
      <Head icon="🔴" label="Live in your communities" count={d.live.length} />
      {d.live.length === 0 ? (
        <div style={{ fontSize: 12.5, color: "rgba(255,255,255,.45)", padding: "4px 2px" }}>
          Nobody&apos;s in a room in your communities right now.
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))",
            gap: 6,
          }}
        >
          {d.live.map((r) => (
            <Link
              key={r.roomId}
              href={
                r.roomId === r.lobbyId
                  ? `/lobby/${encodeURIComponent(r.lobbyId)}`
                  : `/room/${encodeURIComponent(r.roomId)}`
              }
              className="home-recent-row"
              style={{ ...box, borderLeft: `2px solid ${r.accent || "#22c55e"}` }}
            >
              <span style={{ minWidth: 0, flex: 1 }}>
                <span
                  style={{
                    display: "block",
                    fontWeight: 700,
                    fontSize: 13.5,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {r.locked ? "🔒 " : ""}
                  {r.name}
                </span>
                <span
                  style={{
                    display: "block",
                    fontSize: 11.5,
                    color: "rgba(255,255,255,.45)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {r.lobbyName} · {r.names.join(", ")}
                  {r.count > r.names.length ? ` +${r.count - r.names.length}` : ""}
                </span>
              </span>
              <span style={{ fontSize: 11, fontWeight: 800, color: "#22c55e", flexShrink: 0 }}>
                ● {r.count}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
