"use client";

// Admin → Front door → Who can find it. Three choices, saved the moment one is
// picked: public, on Weered only, link only. The API decides what each means
// (api lib/discoverability.ts) and refuses a featured, pinned or place lobby,
// which shows here as locked.
import React, { useState } from "react";
import { LobbyData, S, apiFetch } from "./shared";
import { useWords } from "../../../../lib/floorWords";

type Mode = "public" | "weered" | "link";

const CHOICES: { mode: Mode; name: string; says: string }[] = [
  {
    mode: "public",
    name: "Public",
    says: "In Weered's browse, search and map, and open to Google and other search engines.",
  },
  {
    mode: "weered",
    name: "On Weered only",
    says: "People on Weered can find it. Search engines are told to stay out: no Google results for the community or its forum threads.",
  },
  {
    mode: "link",
    name: "Link only",
    says: "Hidden from browse, search, the map and search engines. Only people you give the link to find it.",
  },
];

export default function DiscoverPicker({
  lobby,
  onRefresh,
}: {
  lobby: LobbyData;
  onRefresh: () => void;
}) {
  const say = useWords();
  const [mode, setMode] = useState<Mode>(lobby.discover || "public");
  const [held, setHeld] = useState(Boolean(lobby.discoverHeld));
  const [saving, setSaving] = useState<Mode | null>(null);
  const [msg, setMsg] = useState("");
  const locked = Boolean(lobby.discoverLocked);

  React.useEffect(() => {
    setMode(lobby.discover || "public");
    setHeld(Boolean(lobby.discoverHeld));
  }, [lobby.discover, lobby.discoverHeld]);

  async function pick(next: Mode) {
    if (locked || saving || next === mode) return;
    setSaving(next);
    setMsg("");
    const j = await apiFetch(`/lobbies/${encodeURIComponent(lobby.id)}/admin/discover`, {
      method: "PATCH",
      body: JSON.stringify({ mode: next }),
    });
    setSaving(null);
    if (j.ok) {
      setMode(j.discover || next);
      setHeld(Boolean(j.discoverHeld));
      setMsg("Saved.");
      onRefresh();
    } else setMsg(j.message || j.error || "Couldn't save that.");
  }

  if (lobby.discoverFloor)
    return (
      <div style={{ marginBottom: 22 }}>
        <div style={S.sectionTitle}>Who can find it</div>
        <div style={{ fontSize: 12, opacity: 0.6, margin: "-4px 0 0", lineHeight: 1.5 }}>
          Everyone on Reply All, in the building and the directory. Search engines are told to stay
          out.
        </div>
      </div>
    );

  return (
    <div style={{ marginBottom: 22 }}>
      <div style={S.sectionTitle}>Who can find it</div>
      <div style={{ fontSize: 12, opacity: 0.6, margin: "-4px 0 10px", lineHeight: 1.5 }}>
        {locked
          ? "Weered features this community, so it stays public."
          : say(
              "Chat rooms are never published as web pages, whichever you pick. This decides who can find the community itself.",
            )}
      </div>
      <div role="radiogroup" aria-label="Who can find it" style={{ display: "grid", gap: 6 }}>
        {CHOICES.map((c) => {
          const on = mode === c.mode;
          return (
            <button
              key={c.mode}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={locked}
              onClick={() => pick(c.mode)}
              style={{
                ...(on ? S.cardHov : S.card),
                display: "flex",
                gap: 10,
                alignItems: "flex-start",
                width: "100%",
                textAlign: "left",
                fontFamily: "inherit",
                color: "inherit",
                cursor: locked ? "default" : "pointer",
                opacity: locked && !on ? 0.45 : 1,
              }}
            >
              <span
                aria-hidden
                style={{
                  flexShrink: 0,
                  width: 14,
                  height: 14,
                  marginTop: 2,
                  borderRadius: 999,
                  border: on ? "4px solid rgb(167,139,250)" : "2px solid rgba(255,255,255,.3)",
                  boxSizing: "border-box",
                }}
              />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13, fontWeight: 700 }}>
                  {c.name}
                  {saving === c.mode ? " · saving..." : ""}
                </span>
                <span style={{ display: "block", fontSize: 11.5, opacity: 0.6, marginTop: 2 }}>
                  {c.says}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {held && mode !== "link" && (
        <div style={{ fontSize: 11.5, opacity: 0.6, marginTop: 8, lineHeight: 1.5 }}>
          New lobbies show in Weered&apos;s browse once three people have joined. Until then
          it&apos;s found by its link.
        </div>
      )}
      {msg && <div style={{ fontSize: 12, opacity: 0.7, marginTop: 8 }}>{msg}</div>}
    </div>
  );
}
