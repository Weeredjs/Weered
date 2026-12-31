"use client";

import { useEffect, useState } from "react";

// The office host's fetch shim sends api.weered.ca to its own /api.
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export type Notice = { id: string; title: string; createdAt: string; authorName?: string };

/** A floor's latest notices: its forum's Announcements, newest first. */
export function useNotices(lobbyId: string): Notice[] {
  const [list, setList] = useState<Notice[]>([]);
  useEffect(() => {
    let live = true;
    setList([]);
    if (!lobbyId) return;
    const q = new URLSearchParams({ lobbyId, category: "ANNOUNCEMENT", sort: "new", limit: "2" });
    fetch(`${API}/forum/posts?${q}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!live || !Array.isArray(j?.posts)) return;
        setList(
          j.posts
            .filter((p: any) => p && typeof p.id === "string" && typeof p.title === "string")
            .map((p: any) => ({
              id: p.id,
              title: p.title,
              createdAt: String(p.createdAt || ""),
              authorName: p.authorName,
            })),
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [lobbyId]);
  return list;
}
