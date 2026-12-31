"use client";
import { API, authHeaders, apiFetch } from "../../../../lib/apiClient";
import RoleGlyph from "../../../../components/RoleGlyph";
export { API, authHeaders, apiFetch };
import React from "react";

export type AdminMember = {
  id: string;
  userId: string;
  name: string;
  role: string;
  roleLevel: number;
  createdAt: string;
  /** What they told the front door (moderators and up only). */
  door?: unknown;
};
export type AdminRoom = {
  id: string;
  name: string;
  locked: boolean;
  ownerId?: string;
  onlineCount: number;
  memberCount: number;
};
export type AdminAudit = {
  id: string;
  type: string;
  actorId: string;
  actorName: string;
  targetId?: string;
  note?: string;
  ts: string;
};
export type AdminBan = { id: string; userId: string; reason: string; createdAt: string };

export type LobbyData = {
  id: string;
  name: string;
  ownerId?: string | null;
  description: string;
  verified: boolean;
  pinned: boolean;
  moduleType: string;
  moduleConfig: any;
  accentColor: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  websiteUrl: string | null;
  keywords: string[];
  enabledModules: string[];
  /** The Design layout (lib/lobbyLayout.ts); null when never designed. */
  layout?: unknown;
  roleNames: Record<string, string>;
  /** Per-level icon shown beside members at that level; blank means none. */
  roleIcons?: Record<string, string>;
  joinMode: string;
  /** A join password is set (it's kept hashed, so never sent back). */
  hasJoinPassword?: boolean;
  blockedWords?: string[];
  blockedDomains?: string[];
  newAccountChatHours?: number;
  newAccountLinkHours?: number;
  memberPerks?: string[];
  /** Who can find it: public, on Weered only, or link only (api lib/discoverability.ts). */
  discover?: "public" | "weered" | "link";
  /** Waiting on three members before Weered lists it (api lib/listingHold.ts). */
  discoverHeld?: boolean;
  /** Featured, pinned or a place: not the owner's to change. */
  discoverLocked?: boolean;
  /** A firm's floor or the Commons: the building's directory lists it, Weered never. */
  discoverFloor?: boolean;
};

export type DashboardData = {
  lobby: LobbyData;
  members: AdminMember[];
  rooms: AdminRoom[];
  audit: AdminAudit[];
  bans: AdminBan[];
  myLevel: number;
  overrideRole: string | null;
  globalRole: string;
  perms: string[];
};

export function fmtDate(s: string) {
  try {
    return new Date(s).toLocaleString();
  } catch {
    return s;
  }
}

export const S = {
  card: {
    borderRadius: 10,
    border: "1px solid rgba(255,255,255,.08)",
    background: "rgba(255,255,255,.03)",
    padding: "11px 14px",
  } as React.CSSProperties,
  cardHov: {
    borderRadius: 10,
    border: "1px solid rgba(124,58,237,.35)",
    background: "rgba(124,58,237,.07)",
    padding: "11px 14px",
  } as React.CSSProperties,
  btn: {
    padding: "6px 12px",
    borderRadius: 8,
    border: "1px solid rgba(255,255,255,.10)",
    background: "rgba(255,255,255,.05)",
    fontSize: 12,
    cursor: "pointer",
    color: "rgba(243,244,246,.88)",
  } as React.CSSProperties,
  btnPri: {
    padding: "6px 12px",
    borderRadius: 8,
    border: "1px solid rgba(124,58,237,.35)",
    background: "rgba(124,58,237,.12)",
    fontSize: 12,
    cursor: "pointer",
    color: "rgb(216,180,254)",
    fontWeight: 600,
  } as React.CSSProperties,
  danger: {
    padding: "6px 12px",
    borderRadius: 8,
    border: "1px solid rgba(239,68,68,.30)",
    background: "rgba(239,68,68,.08)",
    fontSize: 12,
    cursor: "pointer",
    color: "rgba(252,165,165,.90)",
  } as React.CSSProperties,
  success: {
    padding: "6px 12px",
    borderRadius: 8,
    border: "1px solid rgba(16,185,129,.30)",
    background: "rgba(16,185,129,.08)",
    fontSize: 12,
    cursor: "pointer",
    color: "rgb(167,243,208)",
  } as React.CSSProperties,
  input: {
    width: "100%",
    padding: "8px 12px",
    borderRadius: 8,
    border: "1px solid rgba(255,255,255,.10)",
    background: "rgba(0,0,0,.30)",
    fontSize: 13,
    color: "rgba(243,244,246,.92)",
    outline: "none",
    boxSizing: "border-box" as const,
  },
  label: {
    fontSize: 10,
    fontWeight: 700,
    opacity: 0.45,
    letterSpacing: ".7px",
    textTransform: "uppercase" as const,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: 700,
    opacity: 0.6,
    letterSpacing: ".5px",
    textTransform: "uppercase" as const,
    marginBottom: 12,
    paddingBottom: 8,
    borderBottom: "1px solid rgba(255,255,255,.07)",
  },
};

export const LEVEL_COLORS: Record<number, { bg: string; border: string; color: string }> = {
  5: { bg: "rgba(245,158,11,.12)", border: "rgba(245,158,11,.30)", color: "rgb(253,230,138)" },
  4: { bg: "rgba(124,58,237,.12)", border: "rgba(124,58,237,.30)", color: "rgb(216,180,254)" },
  3: { bg: "rgba(14,165,233,.10)", border: "rgba(14,165,233,.28)", color: "rgb(186,230,253)" },
  2: { bg: "rgba(16,185,129,.10)", border: "rgba(16,185,129,.28)", color: "rgb(167,243,208)" },
  1: {
    bg: "rgba(255,255,255,.05)",
    border: "rgba(255,255,255,.10)",
    color: "rgba(255,255,255,.55)",
  },
};

export function LevelBadge({
  level,
  roleNames,
  roleIcons,
}: {
  level: number;
  roleNames: Record<string, string>;
  /** Optional per-level icon; a blank or absent entry just renders no icon. */
  roleIcons?: Record<string, string>;
}) {
  const c = LEVEL_COLORS[level] || LEVEL_COLORS[1];
  const name = roleNames[String(level)] || `Level ${level}`;
  const icon = roleIcons?.[String(level)] || "";
  return (
    <span
      style={{
        fontSize: 10,
        padding: "2px 7px",
        borderRadius: 999,
        background: c.bg,
        border: `1px solid ${c.border}`,
        color: c.color,
        fontWeight: 700,
        letterSpacing: ".4px",
        flexShrink: 0,
      }}
    >
      {icon ? (
        <span style={{ marginRight: 4 }}>
          <RoleGlyph icon={icon} size={12} />
        </span>
      ) : null}
      {name}
    </span>
  );
}

export function OverrideBadge({ role }: { role: string }) {
  if (!role) return null;
  const c =
    role === "GOD"
      ? { bg: "rgba(245,158,11,.12)", border: "rgba(245,158,11,.30)", color: "rgb(253,230,138)" }
      : { bg: "rgba(124,58,237,.12)", border: "rgba(124,58,237,.30)", color: "rgb(216,180,254)" };
  return (
    <span
      style={{
        fontSize: 9,
        padding: "2px 6px",
        borderRadius: 999,
        background: c.bg,
        border: `1px solid ${c.border}`,
        color: c.color,
        fontWeight: 700,
        letterSpacing: ".3px",
        opacity: 0.85,
      }}
    >
      Viewing as {role}
    </span>
  );
}

export const NAV_ITEMS = [
  { id: "branding", label: "Branding", icon: "🎨", minLevel: 4 },
  { id: "modules", label: "What's inside", icon: "🧩", minLevel: 4 },
  { id: "door", label: "Front door", icon: "🛎️", minLevel: 4 },
  { id: "host", label: "Host", icon: "🎙️", minLevel: 4 },
  { id: "automations", label: "Automations", icon: "⏰", minLevel: 4 },
  { id: "pages", label: "Pages", icon: "📖", minLevel: 4 },
  { id: "moderation", label: "Moderation", icon: "🛡️", minLevel: 4 },
  { id: "rooms", label: "Rooms", icon: "🚪", minLevel: 3 },
  // moduleTypes: a tab only some lobbies can use. Challenges is authored per
  // game (its categories are Destiny's: crucible, raid, dungeon, seasonal) and
  // only these lobbies have ever had one, so everyone else was being shown an
  // admin screen for a feature their lobby does not render.
  {
    id: "challenges",
    label: "Challenges",
    icon: "🎯",
    minLevel: 4,
    moduleTypes: ["BUNGIE", "HELLDIVERS2", "CHESS"],
  },
  { id: "tournaments", label: "Tournaments", icon: "🏆", minLevel: 4 },
  { id: "roles", label: "Roles", icon: "👑", minLevel: 5 },
  { id: "tiers", label: "Paid Tiers", icon: "💎", minLevel: 5 },
  { id: "join-requests", label: "Join Requests", icon: "📬", minLevel: 3 },
  { id: "events", label: "Events", icon: "📅", minLevel: 4 },
  { id: "members", label: "Members", icon: "👥", minLevel: 2 },
  { id: "audit", label: "Audit Log", icon: "📋", minLevel: 3 },
  // The owner only (DeleteTab checks it's really them).
  { id: "delete", label: "Delete community", icon: "🗑️", minLevel: 5 },
] as const;

export type NavId = (typeof NAV_ITEMS)[number]["id"];

/**
 * A tab is shown when the viewer has the level for it AND the lobby runs a
 * module that uses it. NAV_ITEMS is `as const`, so only the entries that
 * declare moduleTypes have the property; taking it structurally here keeps
 * NavId's literal ids intact instead of widening the whole list.
 */
export function navAllowedFor(
  // `id` is here only to give this parameter a property in common with every
  // NAV_ITEMS entry. A type whose properties are all optional is a "weak type",
  // and TypeScript rejects a source that shares none of them - which is every
  // tab that does not declare moduleTypes.
  item: { readonly id: string; readonly moduleTypes?: readonly string[] },
  moduleType: string,
): boolean {
  return !item.moduleTypes || item.moduleTypes.includes(moduleType);
}
