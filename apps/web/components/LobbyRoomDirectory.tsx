"use client";
import SlimFaces from "./room/SlimFaces";
import { pollLive } from "@/lib/floodMode";

import RoomDescribe from "./build/RoomDescribe";
import { moduleGlyph, roomMonogram } from "../lib/roomGlyph";
import { showMembers } from "../lib/socialProof";
import AlertsPanel from "./build/AlertsPanel";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useWeered } from "./WeeredProvider";
import { sizedImage } from "../lib/sizedImage";
import RoomSetup from "./office/RoomSetup";
import { isProHost } from "@/lib/officeFloors";
import { isMyOfficeRoom, useOfficeStatus } from "@/lib/myOffice";

const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

interface RoomUser {
  id?: string;
  name?: string;
  avatar?: string;
  isAway?: boolean;
}

// Lobby-wide presence row (from /lobbies/:id/presence) — every online user
// tagged with the room they're in. Passed down by LobbyHall so the directory
// can show full occupant stacks instead of the API's 4-user cap.
export interface LobbyPresenceUser {
  id: string;
  name?: string;
  avatar?: string | null;
  isAway?: boolean;
  roomId?: string;
  roomName?: string;
}

interface RoomData {
  id: string;
  name: string;
  description?: string;
  locked: boolean;
  ownerId?: string;
  _count?: { members: number };
  onlineCount?: number;
  onlineUsers?: RoomUser[];
  lastMessageAt?: string | null;
  lastActiveAt?: number | null;
  pinned?: boolean;
  isEvent?: boolean;
  /** Reply All's room setup: how private (api lib/officeRoomAccess.ts). */
  privacy?: "open" | "private" | "confidential";
  iconUrl?: string | null;
  bannerUrl?: string | null;
  accentColor?: string | null;
  defaultModule?: string | null;
}

// "2m" / "3h" / "2d" — recency chip for quiet rooms.
function timeAgo(iso?: string | null, epochMs?: number | null): string | null {
  const t = iso ? Date.parse(iso) : typeof epochMs === "number" ? epochMs : Number.NaN;
  if (!Number.isFinite(t)) return null;
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return null; // older than a week reads as noise — say nothing
}

function authHeaders(): Record<string, string> {
  try {
    const t = localStorage.getItem("weered_token") || "";
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

function SailMark({ size = 22 }: { size?: number }) {
  return (
    <img
      src="/brand/lobbies/windrose-logo-official.png"
      alt=""
      width={size}
      height={size}
      aria-hidden
      style={{ objectFit: "contain", filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.5))" }}
    />
  );
}

function roomIcon(
  name: string,
  moduleType?: string,
  defaultModule?: string | null,
): React.ReactNode {
  const n = name.toLowerCase();
  if (moduleType === "WINDROSE") {
    if (n.includes("helm") || n.includes("wheel")) return "⚓";
    if (n.includes("crew") || n.includes("mate")) return "🏴‍☠️";
    if (n.includes("captain")) return "🧭";
    if (n.includes("log") || n.includes("journal")) return "📖";
    if (n.includes("bug") || n.includes("hunter")) return "🐛";
    if (n.includes("trading") || n.includes("post") || n.includes("market")) return "💰";
  }
  if (n.includes("tavern")) return "🍺";
  if (n.includes("campaign") || n.includes("table")) return "🎲";
  if (n.includes("dm") || n.includes("workshop") || n.includes("dungeon master")) return "📜";
  if (n.includes("forge") || n.includes("character")) return "⚔️";
  if (n.includes("lore")) return "📖";
  if (n.includes("voice")) return "🎙";
  if (n.includes("lfg") || n.includes("squad")) return "🔥";
  if (n.includes("trading") || n.includes("trade")) return "💱";
  if (n.includes("general")) return "💬";
  if (n.includes("watch") || n.includes("stream")) return "📺";
  if (n.includes("ranked")) return "🏆";
  if (n.includes("chill") || n.includes("lounge")) return "🌙";
  if (n.includes("news") || n.includes("feed")) return "📰";
  if (n.includes("meme") || n.includes("shitpost")) return "🤣";
  if (n.includes("help") || n.includes("support")) return "🛟";
  if (n.includes("music") || n.includes("audio")) return "🎵";
  if (n.includes("art") || n.includes("creative")) return "🎨";
  if (n.includes("cryo") || n.includes("archive")) return "🧊";
  if (n.includes("raid") || n.includes("fireteam") || n.includes("strike")) return "⚔️";
  if (n.includes("clip") || n.includes("highlight")) return "🎬";
  if (n.includes("comms") || n.includes("party")) return "🎧";
  if (n.includes("movie") || n.includes("cinema") || n.includes("film")) return "🍿";
  if (n.includes("tower") || n.includes("hub") || n.includes("hq")) return "🏰";
  if (n.includes("event") || n.includes("tournament")) return "🏟️";
  if (moduleGlyph(defaultModule)) return moduleGlyph(defaultModule);
  if (moduleType === "WINDROSE") return <SailMark size={22} />;
  // No diamond: the room's initials.
  return (
    <span style={{ fontSize: 13, fontWeight: 900, letterSpacing: ".02em", lineHeight: 1 }}>
      {roomMonogram(name)}
    </span>
  );
}

function roomSubtitle(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("tavern")) return "General gathering hall";
  if (n.includes("campaign") || n.includes("table")) return "Play table";
  if (n.includes("dm") || n.includes("workshop")) return "Dungeon Master prep";
  if (n.includes("forge") || n.includes("character")) return "Character building";
  if (n.includes("lore")) return "Lore & discussion";
  if (n.includes("voice")) return "Voice channel";
  if (n.includes("lfg") || n.includes("squad")) return "Looking for group";
  if (n.includes("trading") || n.includes("trade")) return "Trading post";
  if (n.includes("general")) return "General chat";
  if (n.includes("watch") || n.includes("stream")) return "Watch party";
  if (n.includes("ranked")) return "Competitive";
  if (n.includes("chill") || n.includes("lounge")) return "Chill zone";
  return "Text channel";
}

const AV_COLORS = [
  "#5800E5",
  "#22c55e",
  "#f97316",
  "#60a5fa",
  "#ef4444",
  "#eab308",
  "#ec4899",
  "#14b8a6",
];
function avColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffffffff;
  return AV_COLORS[Math.abs(h) % AV_COLORS.length];
}

function meshAngle(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 17 + id.charCodeAt(i)) & 0xffffff;
  return h % 360;
}

const CREATE_LABELS: Record<
  string,
  { btn: string; title: string; placeholder: string; icon: string }
> = {
  DND: {
    btn: "Open a Table",
    title: "Open a Table",
    placeholder: "e.g. Curse of Strahd — Session 4",
    icon: "🎲",
  },
  POKER: {
    btn: "Start a Table",
    title: "Start a Table",
    placeholder: "e.g. $500 Buy-In NLH",
    icon: "♠️",
  },
  STUDY: {
    btn: "Open a Room",
    title: "Create Study Room",
    placeholder: "e.g. Organic Chem Finals Grind",
    icon: "📚",
  },
};
const DEFAULT_LABEL = {
  btn: "Create Room",
  title: "Create Room",
  placeholder: "Room name…",
  icon: "+",
};

const MODULE_OPTIONS_BY_TYPE: Record<string, { value: string; label: string }[]> = {
  POKER: [
    { value: "voice", label: "Voice" },
    { value: "poker", label: "Poker Table" },
  ],
  TRADING: [
    { value: "voice", label: "Voice" },
    { value: "fakeout", label: "FakeOut Trading" },
    { value: "video", label: "Video" },
    { value: "screen", label: "Screen Share" },
  ],
  BUNGIE: [
    { value: "voice", label: "Voice" },
    { value: "destiny", label: "Destiny" },
    { value: "youtube", label: "YouTube" },
    { value: "twitch", label: "Twitch" },
  ],
  RIOT: [
    { value: "voice", label: "Voice" },
    { value: "league", label: "League" },
    { value: "youtube", label: "YouTube" },
    { value: "twitch", label: "Twitch" },
  ],
  FORTNITE: [
    { value: "voice", label: "Voice" },
    { value: "fortnite", label: "Fortnite" },
    { value: "youtube", label: "YouTube" },
    { value: "twitch", label: "Twitch" },
  ],
  PUBG: [
    { value: "voice", label: "Voice" },
    { value: "pubg", label: "PUBG" },
    { value: "youtube", label: "YouTube" },
    { value: "twitch", label: "Twitch" },
  ],
  CS2: [
    { value: "voice", label: "Voice" },
    { value: "cs2", label: "CS2" },
    { value: "youtube", label: "YouTube" },
    { value: "twitch", label: "Twitch" },
  ],
  DOTA2: [
    { value: "voice", label: "Voice" },
    { value: "dota2", label: "Dota 2" },
    { value: "youtube", label: "YouTube" },
    { value: "twitch", label: "Twitch" },
  ],
  STUDY: [
    { value: "voice", label: "Voice" },
    { value: "study", label: "Focus Timer" },
    { value: "video", label: "Video" },
  ],
  DND: [
    { value: "voice", label: "Voice" },
    { value: "dnd", label: "D&D Tools" },
    { value: "youtube", label: "YouTube" },
    { value: "browser", label: "Browser" },
  ],
  HEADQUARTERS: [
    { value: "voice", label: "Voice" },
    { value: "hq", label: "HQ Dashboard" },
    { value: "video", label: "Video" },
    { value: "screen", label: "Screen Share" },
  ],
  NEWS: [
    { value: "voice", label: "Voice" },
    { value: "article", label: "Article Reader" },
    { value: "browser", label: "Browser" },
  ],
};
const DEFAULT_MODULE_OPTIONS = [
  { value: "voice", label: "Voice" },
  { value: "youtube", label: "YouTube" },
  { value: "twitch", label: "Twitch" },
  { value: "browser", label: "Browser" },
  { value: "video", label: "Video" },
  { value: "screen", label: "Screen Share" },
  { value: "article", label: "Article Reader" },
];

export default function LobbyRoomDirectory({
  lobbyId,
  accentColor,
  bannerUrl,
  moduleType,
  style,
  presenceUsers,
  compact,
  cardSize = "m",
}: {
  lobbyId: string;
  accentColor?: string;
  bannerUrl?: string;
  moduleType?: string;
  style?: React.CSSProperties;
  presenceUsers?: LobbyPresenceUser[];
  // Narrow single-column stack (the Lobby tab, where chat holds the centre).
  compact?: boolean;
  /** The lobby's Card size, in the stack: medium is one row with Join beside
   *  the name, small drops the description, large is the full card. */
  cardSize?: "s" | "m" | "l";
}) {
  const slim = !!compact && cardSize !== "l";
  const tiny = !!compact && cardSize === "s";
  const router = useRouter();
  const { join } = useWeered() as any;
  const [rooms, setRooms] = useState<RoomData[]>([]);
  const [loading, setLoading] = useState(true);
  const [lobbyBanner, setLobbyBanner] = useState<string | null>(bannerUrl || null);

  const [showCreate, setShowCreate] = useState(false);
  // On Reply All's floors, Create opens the room setup window (office/RoomSetup.tsx).
  const [setupOpen, setSetupOpen] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [lobbyName, setLobbyName] = useState("");
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const moduleOptions = MODULE_OPTIONS_BY_TYPE[moduleType || ""] || DEFAULT_MODULE_OPTIONS;
  const [defaultModule, setDefaultModule] = useState<string>(moduleOptions[0]?.value || "voice");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [disabledModules, setDisabledModules] = useState<Set<string>>(new Set());

  const accent = accentColor || "#5800E5";
  const LIVE_COLOR = "#22c55e";
  const labels = CREATE_LABELS[moduleType || ""] || DEFAULT_LABEL;

  const load = useCallback(() => {
    fetch(`${API}/lobbies/${encodeURIComponent(lobbyId)}`, { headers: authHeaders() as any })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok && j.lobby?.rooms) setRooms(j.lobby.rooms);
        if (j.ok && j.lobby?.bannerUrl) setLobbyBanner((prev) => prev || j.lobby.bannerUrl);
        if (j.ok && j.lobby?.name) setLobbyName(String(j.lobby.name));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [lobbyId]);

  // Live directory: initial load + 45s poll + refetch on presence WS events
  // (WeeredProvider re-dispatches them as weered:* CustomEvents), debounced so
  // a burst of joins costs one refetch. This is what makes rooms feel alive.
  useEffect(() => {
    setLoading(true);
    load();
    const iv = pollLive(load, 45_000);
    let t: ReturnType<typeof setTimeout> | null = null;
    const onActivity = () => {
      if (t) clearTimeout(t);
      t = setTimeout(load, 800);
    };
    const events = ["weered:lobby:activity", "weered:presence:join", "weered:presence:leave"];
    for (const e of events) window.addEventListener(e, onActivity);
    return () => {
      iv();
      if (t) clearTimeout(t);
      for (const e of events) window.removeEventListener(e, onActivity);
    };
  }, [load]);

  // Full per-room occupant lists from lobby presence (uncapped, with away
  // state) — beats the API's 4-user onlineUsers cap when available.
  const occupantsByRoom = useMemo(() => {
    const m = new Map<string, RoomUser[]>();
    for (const u of presenceUsers || []) {
      if (!u.roomId) continue;
      const arr = m.get(u.roomId) || [];
      arr.push({ id: u.id, name: u.name, avatar: u.avatar || undefined, isAway: u.isAway });
      m.set(u.roomId, arr);
    }
    return m;
  }, [presenceUsers]);

  // Mplayer ordering: people first. Occupied rooms float to the top by live
  // headcount; quiet rooms fall back to event > pinned > most recent chatter.
  const sortedRooms = useMemo(() => {
    const recency = (r: RoomData) => {
      const t = r.lastMessageAt ? Date.parse(r.lastMessageAt) : Number.NaN;
      return Number.isFinite(t) ? t : 0;
    };
    const liveOf = (r: RoomData) =>
      Math.max(r.onlineCount ?? 0, occupantsByRoom.get(r.id)?.length ?? 0);
    return [...rooms].sort((a, b) => {
      const live = liveOf(b) - liveOf(a);
      if (live !== 0) return live;
      const ev = Number(b.isEvent ?? false) - Number(a.isEvent ?? false);
      if (ev !== 0) return ev;
      const pin = Number(b.pinned ?? false) - Number(a.pinned ?? false);
      if (pin !== 0) return pin;
      const rec = recency(b) - recency(a);
      if (rec !== 0) return rec;
      return (a.name || "").localeCompare(b.name || "");
    });
  }, [rooms, occupantsByRoom]);

  function handleJoin(room: RoomData) {
    try {
      join?.(`room:${room.id}`);
    } catch {}
    router.push(`/room/${encodeURIComponent(room.id)}`);
  }

  async function handleCreate() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setCreating(true);
    setCreateError("");
    try {
      const res = await fetch(`${API}/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          name: trimmed,
          lobbyId,
          defaultModule,
          disabledModules: Array.from(disabledModules).filter((m) => m !== defaultModule),
        }),
      });
      const j = await res.json();
      if (j.ok) {
        setNewName("");
        setShowCreate(false);
        try {
          join?.(`room:${j.id}`);
        } catch {}
        router.push(`/room/${encodeURIComponent(j.id)}`);
      } else {
        setCreateError(j.message || j.error || "Failed to create");
      }
    } catch {
      setCreateError("Network error");
    } finally {
      setCreating(false);
    }
  }

  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 80,
          position: "relative",
          ...style,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
            zIndex: 2,
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              border: `2px solid ${accent}33`,
              borderTop: `2px solid ${accent}`,
              borderRadius: "50%",
              animation: "weered-room-spin 0.8s linear infinite",
            }}
          />
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "rgba(255,255,255,.3)",
              letterSpacing: "0.04em",
            }}
          >
            Loading rooms
          </div>
        </div>
      </div>
    );
  }

  const roomSetup = setupOpen && (
    <RoomSetup
      lobbyId={lobbyId}
      floorName={lobbyName}
      onClose={() => setSetupOpen(false)}
      onMade={(id) => {
        setSetupOpen(false);
        try {
          join?.(`room:${id}`);
        } catch {}
        router.push(`/room/${encodeURIComponent(id)}`);
      }}
    />
  );

  if (rooms.length === 0) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 80,
          gap: 14,
          position: "relative",
          ...style,
        }}
      >
        <div style={{ fontSize: 40, opacity: 0.15, zIndex: 2 }}>🚪</div>
        <div style={{ fontSize: 14, fontWeight: 800, color: "rgba(255,255,255,.55)", zIndex: 2 }}>
          No rooms open here.
        </div>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,.35)", zIndex: 2, marginTop: -6 }}>
          Be the first to start one.
        </div>
        <button
          onClick={() => (isProHost() ? setSetupOpen(true) : setShowCreate(true))}
          style={{
            zIndex: 2,
            padding: "8px 22px",
            borderRadius: 10,
            cursor: "pointer",
            border: `1px solid ${accent}44`,
            background: `${accent}18`,
            color: "rgba(243,244,246,.7)",
            fontSize: 12,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span>{labels.icon}</span> {labels.btn}
        </button>
        {roomSetup}
        {showCreate && (
          <div
            style={{
              zIndex: 2,
              width: "100%",
              maxWidth: 400,
              marginTop: 8,
              padding: "14px 16px",
              borderRadius: 12,
              border: `1px solid ${accent}28`,
              background: `${accent}08`,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", gap: 8 }}>
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCreate();
                }}
                placeholder={labels.placeholder}
                maxLength={64}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: `1px solid ${accent}22`,
                  background: "rgba(0,0,0,.3)",
                  color: "rgba(243,244,246,.9)",
                  fontSize: 12,
                  outline: "none",
                  fontFamily: "inherit",
                }}
              />
              <button
                onClick={handleCreate}
                disabled={creating || !newName.trim()}
                style={{
                  padding: "8px 20px",
                  borderRadius: 8,
                  cursor: creating || !newName.trim() ? "default" : "pointer",
                  border: `1px solid ${accent}44`,
                  background: `${accent}22`,
                  color: "rgba(243,244,246,.9)",
                  fontSize: 12,
                  fontWeight: 700,
                  opacity: creating || !newName.trim() ? 0.4 : 1,
                }}
              >
                {creating ? "…" : "Go"}
              </button>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  fontSize: 11,
                  color: "rgba(255,255,255,.5)",
                  letterSpacing: ".06em",
                  textTransform: "uppercase",
                }}
              >
                opens with
              </span>
              <select
                value={defaultModule}
                onChange={(e) => setDefaultModule(e.target.value)}
                style={{
                  flex: 1,
                  padding: "6px 10px",
                  borderRadius: 8,
                  border: `1px solid ${accent}22`,
                  background: "rgba(0,0,0,.3)",
                  color: "rgba(243,244,246,.9)",
                  fontSize: 12,
                  outline: "none",
                }}
              >
                {moduleOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced((s) => !s)}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  fontSize: 10,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: "rgba(255,255,255,.4)",
                  fontWeight: 700,
                }}
              >
                {showAdvanced ? "▾" : "▸"} disable specific modules
                {disabledModules.size > 0 ? ` (${disabledModules.size})` : ""}
              </button>
              {showAdvanced && (
                <div
                  style={{
                    marginTop: 6,
                    display: "grid",
                    gridTemplateColumns: "repeat(2, 1fr)",
                    gap: 4,
                  }}
                >
                  {moduleOptions.map((opt) => {
                    if (opt.value === defaultModule) return null;
                    const isOff = disabledModules.has(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setDisabledModules((prev) => {
                            const next = new Set(prev);
                            if (next.has(opt.value)) next.delete(opt.value);
                            else next.add(opt.value);
                            return next;
                          })
                        }
                        style={{
                          padding: "5px 8px",
                          borderRadius: 6,
                          fontSize: 11,
                          fontFamily: "monospace",
                          textAlign: "left",
                          cursor: "pointer",
                          border: `1px solid ${isOff ? "rgba(239,68,68,.35)" : "rgba(255,255,255,.08)"}`,
                          background: isOff ? "rgba(239,68,68,.08)" : "rgba(255,255,255,.02)",
                          color: isOff ? "rgba(252,165,165,.85)" : "rgba(243,244,246,.55)",
                        }}
                      >
                        <span
                          style={{
                            display: "inline-block",
                            width: 10,
                            height: 10,
                            borderRadius: 2,
                            marginRight: 6,
                            border: "1px solid",
                            borderColor: isOff ? "rgba(252,165,165,.6)" : "rgba(255,255,255,.2)",
                            background: isOff ? "rgba(239,68,68,.4)" : "transparent",
                            verticalAlign: "middle",
                          }}
                        />
                        {opt.label}
                        {isOff && " ×"}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {createError && <div style={{ fontSize: 11, color: "#ef4444" }}>{createError}</div>}
            <RoomDescribe
              lobbyId={lobbyId}
              accent={accent}
              onMade={(id) => {
                setShowCreate(false);
                try {
                  join?.(`room:${id}`);
                } catch {}
                router.push(`/room/${encodeURIComponent(id)}`);
              }}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ flex: 1, overflowY: "auto", position: "relative", ...style }}>
      {lobbyBanner && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 0,
            overflow: "hidden",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: "-20px",
              // Blurred to a glow, so a small copy does (lib/sizedImage.ts).
              backgroundImage: `url("${sizedImage(lobbyBanner, 640)}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              filter: "blur(40px) saturate(0.6) brightness(0.25)",
              opacity: 0.5,
              transform: "scale(1.1)",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(ellipse at center, transparent 20%, rgba(0,0,0,.7) 100%)",
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: "40%",
              background: "linear-gradient(to top, var(--weered-panel2, #0f1117), transparent)",
            }}
          />
        </div>
      )}

      <div style={{ position: "relative", zIndex: 1, padding: "20px 22px 32px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <div
            style={{
              width: 3,
              height: 18,
              borderRadius: 2,
              background: accent,
              boxShadow: `0 0 8px ${accent}55`,
            }}
          />
          <span
            className="weered-rooms-section-label"
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "rgba(255,255,255,.5)",
            }}
          >
            Rooms
          </span>
          <span
            className="weered-rooms-section-count"
            style={{
              fontSize: 10,
              fontFamily: "monospace",
              fontWeight: 700,
              color: "rgba(255,255,255,.25)",
              background: "rgba(255,255,255,.06)",
              border: "1px solid rgba(255,255,255,.08)",
              borderRadius: 99,
              padding: "2px 10px",
            }}
          >
            {rooms.length}
          </span>
          <div
            className="weered-rooms-section-divider"
            style={{ flex: 1, height: 1, background: "rgba(255,255,255,.06)" }}
          />

          <button
            type="button"
            className="weered-rooms-create-btn"
            data-guest-hide
            onClick={() => {
              setShowAlerts((v) => !v);
              setShowCreate(false);
            }}
            title="Get pinged when a room fills up"
            style={{
              padding: "4px 12px",
              borderRadius: 8,
              cursor: "pointer",
              border: `1px solid ${accent}33`,
              background: showAlerts ? `${accent}22` : `${accent}0c`,
              color: showAlerts ? "rgba(243,244,246,.9)" : "rgba(243,244,246,.55)",
              fontSize: 11,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 5,
              flexShrink: 0,
            }}
          >
            <span style={{ fontSize: 12 }}>{showAlerts ? "✕" : "🔔"}</span>
            {showAlerts ? "Close" : "Alerts"}
          </button>

          <button
            className="weered-rooms-create-btn"
            data-guest-hide
            onClick={() => {
              if (isProHost()) {
                setSetupOpen(true);
                setShowAlerts(false);
                return;
              }
              setShowCreate((v) => !v);
              setShowAlerts(false);
              setCreateError("");
            }}
            style={{
              padding: "4px 14px",
              borderRadius: 8,
              cursor: "pointer",
              border: `1px solid ${accent}33`,
              background: showCreate ? `${accent}22` : `${accent}0c`,
              color: showCreate ? "rgba(243,244,246,.9)" : "rgba(243,244,246,.55)",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.02em",
              transition: "all .15s",
              display: "flex",
              alignItems: "center",
              gap: 5,
              flexShrink: 0,
            }}
            onMouseEnter={(e) => {
              if (!showCreate) {
                e.currentTarget.style.background = `${accent}18`;
                e.currentTarget.style.color = "rgba(243,244,246,.8)";
              }
            }}
            onMouseLeave={(e) => {
              if (!showCreate) {
                e.currentTarget.style.background = `${accent}0c`;
                e.currentTarget.style.color = "rgba(243,244,246,.55)";
              }
            }}
          >
            <span style={{ fontSize: 13 }}>{showCreate ? "✕" : labels.icon}</span>
            {showCreate ? "Cancel" : labels.btn}
          </button>
        </div>

        {roomSetup}
        {showAlerts && (
          <AlertsPanel
            lobbyId={lobbyId}
            lobbyName={lobbyName || "This community"}
            accent={accent}
            rooms={rooms.map((r) => ({ id: r.id, name: r.name || r.id }))}
          />
        )}

        {showCreate && (
          <div
            className="weered-rooms-create-form"
            style={{
              marginBottom: 18,
              padding: "14px 16px",
              borderRadius: 12,
              border: `1px solid ${accent}28`,
              background: `${accent}08`,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: "rgba(243,244,246,.8)" }}>
              {labels.title}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCreate();
                }}
                placeholder={labels.placeholder}
                maxLength={64}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: `1px solid ${accent}22`,
                  background: "rgba(0,0,0,.3)",
                  color: "rgba(243,244,246,.9)",
                  fontSize: 12,
                  outline: "none",
                  fontFamily: "inherit",
                }}
              />
              <button
                onClick={handleCreate}
                disabled={creating || !newName.trim()}
                style={{
                  padding: "8px 20px",
                  borderRadius: 8,
                  cursor: creating || !newName.trim() ? "default" : "pointer",
                  border: `1px solid ${accent}44`,
                  background: `${accent}22`,
                  color: "rgba(243,244,246,.9)",
                  fontSize: 12,
                  fontWeight: 700,
                  opacity: creating || !newName.trim() ? 0.4 : 1,
                  transition: "all .15s",
                  flexShrink: 0,
                }}
              >
                {creating ? "…" : "Go"}
              </button>
            </div>
            {createError && <div style={{ fontSize: 11, color: "#ef4444" }}>{createError}</div>}
            <RoomDescribe
              lobbyId={lobbyId}
              accent={accent}
              onMade={(id) => {
                setShowCreate(false);
                try {
                  join?.(`room:${id}`);
                } catch {}
                router.push(`/room/${encodeURIComponent(id)}`);
              }}
            />
          </div>
        )}

        {/* Columns never grow to fit a card's content. The lobby themes un-clip
            event cards (overflow: visible, for their corner hexes), and without
            these floors one card's text widened the whole column under the chat. */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: compact
              ? "minmax(0, 1fr)"
              : "repeat(auto-fill, minmax(min(300px, 100%), 1fr))",
            gap: slim ? 6 : compact ? 8 : 14,
          }}
        >
          {sortedRooms.map((room) => {
            const customIcon = room.iconUrl ? String(room.iconUrl) : null;
            const customBanner = room.bannerUrl ? String(room.bannerUrl) : null;
            const icon: React.ReactNode = customIcon ? (
              <img
                src={customIcon}
                alt=""
                aria-hidden
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              roomIcon(room.name, moduleType, room.defaultModule)
            );
            const subtitle = room.description || roomSubtitle(room.name);
            const memberCount = room._count?.members ?? 0;
            const occupants = occupantsByRoom.get(room.id) ?? room.onlineUsers ?? [];
            const liveCount = Math.max(room.onlineCount ?? 0, occupants.length);
            const isLive = liveCount > 0;
            const onlineUsers: RoomUser[] = occupants;
            const quietAgo = isLive ? null : timeAgo(room.lastMessageAt, room.lastActiveAt);
            // Medium and small cards carry the footer's line beside the description.
            const slimMeta = isLive
              ? null
              : showMembers(memberCount)
                ? `${memberCount} joined`
                : quietAgo
                  ? `active ${quietAgo}`
                  : null;

            const cardColor =
              room.accentColor && /^#[0-9a-f]{6}$/i.test(room.accentColor)
                ? room.accentColor
                : isLive
                  ? LIVE_COLOR
                  : accent;
            const angle = meshAngle(room.id);
            const joinChip = (
              <span
                className="weered-room-join"
                style={{
                  flexShrink: 0,
                  fontSize: 11,
                  fontWeight: 700,
                  padding: slim ? "4px 11px" : "5px 14px",
                  borderRadius: 8,
                  background: `${cardColor}12`,
                  border: `1px solid ${cardColor}25`,
                  color: "rgba(243,244,246,.7)",
                  transition: "all .18s",
                  letterSpacing: "0.02em",
                }}
              >
                Join →
              </span>
            );

            const cssVars = {
              "--card-glow": isLive ? "rgba(34,197,94,.15)" : `${accent}18`,
              "--card-border-hover": isLive ? "rgba(34,197,94,.40)" : `${accent}40`,
              "--card-join-bg": isLive ? "rgba(34,197,94,.22)" : `${accent}22`,
              "--card-join-border": isLive ? "rgba(34,197,94,.40)" : `${accent}40`,
            } as React.CSSProperties;

            return (
              <div
                key={room.id}
                onClick={() => handleJoin(room)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleJoin(room);
                  }
                }}
                className={`weered-room-card${room.isEvent ? " weered-room-card-event" : ""}`}
                data-pinned={room.pinned ? "true" : "false"}
                style={{
                  position: "relative",
                  overflow: "hidden",
                  minWidth: 0,
                  borderRadius: 14,
                  cursor: "pointer",
                  border: `1px solid ${cardColor}22`,
                  transition: "all .22s ease",
                  background: "transparent",
                  ...cssVars,
                }}
              >
                {customBanner && (
                  <div
                    aria-hidden
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: 0,
                      backgroundImage: `url("${customBanner}")`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                      opacity: 0.55,
                    }}
                  />
                )}
                {customBanner && (
                  <div
                    aria-hidden
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: 0,
                      background: `linear-gradient(180deg, rgba(10,12,20,.30) 0%, rgba(10,12,20,.65) 60%, rgba(10,12,20,.85) 100%)`,
                    }}
                  />
                )}

                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 0,
                    background: [
                      `radial-gradient(ellipse at ${20 + (angle % 40)}% ${15 + (angle % 30)}%, ${cardColor}14 0%, transparent 60%)`,
                      `radial-gradient(ellipse at ${70 + (angle % 20)}% ${75 - (angle % 25)}%, ${cardColor}0c 0%, transparent 55%)`,
                      `linear-gradient(${angle}deg, rgba(255,255,255,.02) 0%, rgba(255,255,255,.005) 100%)`,
                    ].join(", "),
                    transition: "opacity .22s",
                    opacity: customBanner ? 0.4 : 1,
                  }}
                />

                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 0,
                    borderRadius: 14,
                    background: "rgba(255,255,255,.02)",
                    backdropFilter: customBanner ? "blur(2px)" : "blur(12px)",
                    WebkitBackdropFilter: customBanner ? "blur(2px)" : "blur(12px)",
                  }}
                />

                <div
                  style={{
                    position: "relative",
                    zIndex: 1,
                    height: 2,
                    background: isLive
                      ? `linear-gradient(90deg, ${LIVE_COLOR}44, ${LIVE_COLOR}, ${LIVE_COLOR}44)`
                      : `linear-gradient(90deg, ${accent}22, ${accent}77, ${accent}22)`,
                  }}
                />

                <div
                  style={{
                    position: "relative",
                    zIndex: 1,
                    padding: tiny ? "8px 12px" : slim ? "10px 12px" : "16px 18px 18px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: slim ? "center" : "flex-start",
                      gap: slim ? 10 : 12,
                      marginBottom: slim ? 0 : 10,
                    }}
                  >
                    <div
                      style={{
                        width: tiny ? 26 : slim ? 34 : 48,
                        height: tiny ? 26 : slim ? 34 : 48,
                        borderRadius: tiny ? 7 : slim ? 9 : 12,
                        flexShrink: 0,
                        background: customIcon
                          ? "rgba(0,0,0,.25)"
                          : `linear-gradient(135deg, ${cardColor}1a, ${cardColor}0a)`,
                        border: `1px solid ${cardColor}28`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: tiny ? 13 : slim ? 16 : 22,
                        boxShadow: `0 0 16px ${cardColor}10`,
                        overflow: "hidden",
                      }}
                    >
                      {icon}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        className="weered-room-card-name"
                        style={{
                          fontWeight: 800,
                          fontSize: slim ? 14 : 15,
                          lineHeight: 1.25,
                          color: "rgba(243,244,246,.95)",
                          letterSpacing: "-0.3px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        {room.isEvent && (
                          <span
                            className="weered-event-badge"
                            style={{
                              flexShrink: 0,
                              fontSize: 9,
                              fontWeight: 900,
                              letterSpacing: ".14em",
                              padding: "3px 7px",
                              borderRadius: 4,
                              background: "linear-gradient(90deg, #8b5cf6 0%, #ec4899 100%)",
                              color: "white",
                              textTransform: "uppercase",
                              boxShadow: "0 0 10px rgba(139,92,246,0.55)",
                            }}
                          >
                            EVENT
                          </span>
                        )}
                        <span
                          style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {room.name}
                        </span>
                        {room.privacy === "confidential" ? (
                          <span
                            className="ofc-room-privacy"
                            title="Confidential: invited people only"
                          >
                            🛡
                          </span>
                        ) : room.privacy === "private" ? (
                          <span className="ofc-room-privacy" title="Private: invited people only">
                            🔒
                          </span>
                        ) : null}
                      </div>
                      {!tiny && (
                        <div
                          className="weered-room-subtitle"
                          style={{
                            // 11px at 45% was unreadable on the themed lobbies (2026-11-10).
                            fontSize: 12,
                            color: "rgba(148,163,184,.72)",
                            marginTop: slim ? 2 : 3,
                            lineHeight: 1.4,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {slim ? [slimMeta, subtitle].filter(Boolean).join(" · ") : subtitle}
                        </div>
                      )}
                    </div>

                    {slim && isLive && <SlimFaces users={onlineUsers} />}
                    {isLive ? (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "4px 10px",
                          borderRadius: 99,
                          flexShrink: 0,
                          background: "rgba(34,197,94,.10)",
                          border: "1px solid rgba(34,197,94,.22)",
                          boxShadow: "0 0 12px rgba(34,197,94,.08)",
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            background: "#22c55e",
                            boxShadow: "0 0 8px #22c55e",
                            animation: "weered-room-pulse 2s ease-in-out infinite",
                          }}
                        />
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: "rgba(134,239,172,.9)",
                            fontFamily: "monospace",
                          }}
                        >
                          {liveCount}
                        </span>
                      </div>
                    ) : room.locked ? (
                      <LockBadge roomId={String(room.id)} ownerId={room.ownerId} />
                    ) : null}
                    {slim && joinChip}
                  </div>

                  {!slim && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingTop: 12,
                        borderTop: "1px solid rgba(255,255,255,.04)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {onlineUsers.length > 0 && (
                          <div style={{ display: "flex", alignItems: "center" }}>
                            {onlineUsers.slice(0, 4).map((u, i) => {
                              const name = u.name || "?";
                              const color = avColor(name);
                              return (
                                <div
                                  key={u.id || i}
                                  title={name}
                                  style={{
                                    width: 24,
                                    height: 24,
                                    borderRadius: "50%",
                                    border: "2px solid rgba(15,17,23,.9)",
                                    marginLeft: i === 0 ? 0 : -8,
                                    zIndex: 4 - i,
                                    position: "relative",
                                    overflow: "hidden",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: 10,
                                    fontWeight: 700,
                                    color: "rgba(255,255,255,.85)",
                                    background: u.avatar
                                      ? "transparent"
                                      : `linear-gradient(135deg, ${color}55, ${color}aa)`,
                                    flexShrink: 0,
                                  }}
                                >
                                  {u.avatar ? (
                                    <img
                                      src={u.avatar}
                                      alt={name + " avatar"}
                                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                    />
                                  ) : (
                                    (name[0]?.toUpperCase() ?? "?")
                                  )}
                                </div>
                              );
                            })}
                            {liveCount > 4 && (
                              <div
                                style={{
                                  width: 24,
                                  height: 24,
                                  borderRadius: "50%",
                                  border: "2px solid rgba(15,17,23,.9)",
                                  marginLeft: -8,
                                  zIndex: 0,
                                  background: "rgba(255,255,255,.06)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: 9,
                                  fontWeight: 700,
                                  color: "rgba(255,255,255,.4)",
                                  fontFamily: "monospace",
                                }}
                              >
                                +{liveCount - 4}
                              </div>
                            )}
                          </div>
                        )}

                        <span
                          style={{
                            fontSize: 10,
                            color: "rgba(148,163,184,.35)",
                            fontFamily: "monospace",
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            style={{ opacity: 0.5 }}
                          >
                            <circle cx="12" cy="8" r="3.5" />
                            <path d="M5.5 21v-1.5A5 5 0 0110.5 14h3a5 5 0 015 5.5V21" />
                          </svg>
                          {isLive
                            ? `${liveCount} here now`
                            : showMembers(memberCount)
                              ? `${memberCount} joined${quietAgo ? ` · ${quietAgo}` : ""}`
                              : quietAgo
                                ? `active ${quietAgo}`
                                : "Be first in"}
                        </span>
                      </div>

                      {joinChip}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <style>{`
        @keyframes weered-room-spin { to { transform: rotate(360deg); } }
        @keyframes weered-room-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .5; } }

        .weered-room-card {
          will-change: transform, box-shadow;
        }
        .weered-room-card:hover {
          transform: translateY(-3px) !important;
          box-shadow:
            0 16px 40px rgba(0,0,0,.4),
            0 0 30px var(--card-glow, rgba(88,0,229,.12)),
            inset 0 1px 0 rgba(255,255,255,.04) !important;
          border-color: var(--card-border-hover, rgba(88,0,229,.35)) !important;
        }
        .weered-room-card:hover .weered-room-join {
          background: var(--card-join-bg, rgba(88,0,229,.22)) !important;
          color: rgba(255,255,255,.9) !important;
          border-color: var(--card-join-border, rgba(88,0,229,.4)) !important;
        }
      `}</style>
    </div>
  );
}

/** A locked room's mark: a lock, or a no-entry sign when it's someone's office
 *  with its door set to Do not disturb. An icon, its words on hover (James
 *  2026-12-06: the "Locked" pill crowded the card). */
function LockBadge({ roomId, ownerId }: { roomId: string; ownerId?: string }) {
  const office = isMyOfficeRoom(roomId);
  const status = useOfficeStatus(office ? ownerId : null, office);
  const dnd = office && status?.label === "Do not disturb";
  const say = dnd ? "Do not disturb" : "Locked: knock to come in";
  return (
    <span
      title={say}
      aria-label={say}
      role="img"
      style={{
        flexShrink: 0,
        width: 26,
        height: 26,
        borderRadius: 99,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 12,
        background: dnd ? "rgba(239,68,68,.14)" : "rgba(239,68,68,.06)",
        border: `1px solid ${dnd ? "rgba(239,68,68,.45)" : "rgba(239,68,68,.18)"}`,
      }}
    >
      {dnd ? "⛔" : "🔒"}
    </span>
  );
}
