"use client";

// The forum, read and written right on a floor and in its rooms (James
// 2026-12-06: "Have a read and write feed available right in the lobby/floor
// AND a tab in the rooms"; to me: the floor's own forum and the Commons',
// switchable, as a panel beside the rooms). A floor's posts carry its id
// (api routes/forum.ts); a post opens in full at /forum/<id>.

import Portal from "./Portal";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const COMMONS = "commons";

type Post = {
  id: string;
  title: string;
  authorName?: string;
  author?: { name?: string } | null;
  commentCount?: number;
  createdAt: string;
  pinned?: boolean;
};

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d}d` : new Date(iso).toLocaleDateString();
};

export default function FloorForum({
  lobbyId,
  floorName,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  /** In a room it's a panel with a close button. */
  onClose?: () => void;
}) {
  const own = lobbyId !== COMMONS;
  const [scope, setScope] = useState<"floor" | "commons">(own ? "floor" : "commons");
  const where = scope === "floor" ? lobbyId : COMMONS;
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [writing, setWriting] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(() => {
    fetch(`${API}/forum/posts?lobbyId=${encodeURIComponent(where)}&sort=new&limit=20`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((j) => setPosts(Array.isArray(j?.posts) ? j.posts : []))
      .catch(() => setPosts([]));
  }, [where]);
  useEffect(() => {
    setPosts(null);
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const post = async () => {
    if (busy || !title.trim() || !body.trim()) return;
    setBusy(true);
    setNote("");
    const r = await fetch(`${API}/forum/posts`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: title.trim(), body: body.trim(), lobbyId: where }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok)
      return setNote(
        j?.error === "automod_blocked"
          ? "That post was held back."
          : j?.error || "That didn't post. Try again.",
      );
    setTitle("");
    setBody("");
    setWriting(false);
    load();
  };

  const view = (
    <section className={`ofc-forum${onClose ? " is-panel" : ""}`} aria-label="Forum">
      <style>{CSS}</style>
      <header>
        <b>Forum</b>
        {own && (
          <div className="ofc-forum-switch" role="tablist" aria-label="Which forum">
            <button
              type="button"
              role="tab"
              aria-selected={scope === "floor"}
              className={scope === "floor" ? "is-on" : ""}
              onClick={() => setScope("floor")}
              title={floorName}
            >
              This floor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === "commons"}
              className={scope === "commons" ? "is-on" : ""}
              onClick={() => setScope("commons")}
            >
              Commons
            </button>
          </div>
        )}
        {onClose && (
          <button
            type="button"
            className="ofc-forum-x"
            aria-label="Close the forum"
            onClick={onClose}
          >
            ×
          </button>
        )}
      </header>

      {writing ? (
        <form
          className="ofc-forum-write"
          onSubmit={(e) => {
            e.preventDefault();
            void post();
          }}
        >
          <input
            value={title}
            maxLength={200}
            placeholder="Title"
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            value={body}
            maxLength={10000}
            placeholder={
              scope === "floor" ? `Write to ${floorName}` : "Write to everyone in the Commons"
            }
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="ofc-forum-row">
            <button
              type="submit"
              className="is-main"
              disabled={busy || !title.trim() || !body.trim()}
            >
              {busy ? "Posting…" : "Post"}
            </button>
            <button type="button" onClick={() => setWriting(false)}>
              Cancel
            </button>
            {note && <span className="ofc-forum-note">{note}</span>}
          </div>
        </form>
      ) : (
        <button type="button" className="ofc-forum-start" onClick={() => setWriting(true)}>
          Write a post{scope === "floor" ? ` to ${floorName}` : " to the Commons"}
        </button>
      )}

      <ul className="ofc-forum-list">
        {posts === null ? (
          <li className="ofc-forum-empty">Reading…</li>
        ) : posts.length === 0 ? (
          <li className="ofc-forum-empty">
            {scope === "floor"
              ? "Nothing posted on this floor yet. Start it off."
              : "Nothing in the Commons yet."}
          </li>
        ) : (
          posts.map((p) => (
            <li key={p.id}>
              <Link href={`/forum/${encodeURIComponent(p.id)}`}>
                <b>
                  {p.pinned ? "📌 " : ""}
                  {p.title}
                </b>
                <span>
                  {p.author?.name || p.authorName || "Member"} · {ago(p.createdAt)}
                  {p.commentCount
                    ? ` · ${p.commentCount} ${p.commentCount === 1 ? "reply" : "replies"}`
                    : ""}
                </span>
              </Link>
            </li>
          ))
        )}
      </ul>
    </section>
  );
  // In a room or on a narrow floor it's a panel: drawn on the page itself (Portal.tsx).
  return onClose ? <Portal>{view}</Portal> : view;
}

const CSS = `
.ofc-forum{display:flex;flex-direction:column;min-height:0;height:100%;border-radius:12px;overflow:hidden;color:#EEF3F9;
  background:color-mix(in srgb,var(--o-0c2140,#0c2140) 92%,transparent);border:1px solid var(--o-1e3a5f,#1e3a5f)}
.ofc-forum.is-panel{position:fixed;top:72px;right:14px;bottom:14px;width:min(380px,calc(100vw - 28px));height:auto;z-index:9000;box-shadow:0 24px 60px rgba(0,0,0,.55)}
.ofc-forum header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.07)}
.ofc-forum header b{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:rgba(214,226,240,.9)}
.ofc-forum-switch{margin-left:auto;display:inline-flex;border:1px solid rgba(239,159,39,.4);border-radius:999px;overflow:hidden}
.ofc-forum-switch button{appearance:none;cursor:pointer;background:none;border:none;color:rgba(214,226,240,.85);font:inherit;font-size:11.5px;font-weight:700;padding:4px 10px}
.ofc-forum-switch button.is-on{background:#EF9F27;color:#14121F}
.ofc-forum-x{appearance:none;background:none;border:none;color:rgba(170,186,206,.95);font-size:20px;cursor:pointer;margin-left:4px}
.ofc-forum:not(.is-panel) .ofc-forum-x{display:none}
.ofc-forum-start{appearance:none;cursor:text;text-align:left;margin:10px 12px 4px;padding:9px 11px;border-radius:9px;border:1px solid rgba(255,255,255,.14);
  background:rgba(0,0,0,.22);color:rgba(170,186,206,.95);font:inherit;font-size:13px}
.ofc-forum-write{display:flex;flex-direction:column;gap:6px;padding:10px 12px 4px}
.ofc-forum-write input,.ofc-forum-write textarea{appearance:none;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.16);color:#EEF3F9;border-radius:8px;padding:8px 10px;font:inherit;font-size:13.5px}
.ofc-forum-write textarea{min-height:110px;resize:vertical}
.ofc-forum-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ofc-forum-row button{appearance:none;cursor:pointer;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#EEF3F9;border-radius:8px;padding:6px 12px;font:inherit;font-size:13px;font-weight:700}
.ofc-forum-row button.is-main{border-color:#EF9F27;background:#EF9F27;color:#14121F}
.ofc-forum-row button:disabled{opacity:.55}
.ofc-forum-note{font-size:12px;color:#F2A49C}
.ofc-forum-list{list-style:none;margin:6px 0 0;padding:0 6px 10px;overflow-y:auto;flex:1;min-height:0;scrollbar-width:thin}
.ofc-forum-list li a{display:flex;flex-direction:column;gap:2px;padding:8px 8px;border-radius:8px;color:inherit;text-decoration:none}
.ofc-forum-list li a:hover{background:rgba(255,255,255,.05)}
.ofc-forum-list li b{font-size:13.5px;font-weight:700;line-height:1.3}
.ofc-forum-list li span{font-size:11.5px;color:rgba(170,186,206,.85)}
.ofc-forum-empty{padding:12px 8px;font-size:12.5px;color:rgba(170,186,206,.85)}
`;
