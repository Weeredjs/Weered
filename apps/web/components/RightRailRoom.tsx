"use client";
import InviteModal from "./InviteModal";
import { LogoMenu } from "./LogoMenu";
import { useOverlay } from "./overlays/OverlayProvider";
import { useWeered, useRoomUsers } from "./WeeredProvider";
import { useVoice } from "./VoiceContext";
import { callRoomId } from "@/lib/callStaysHere";
import { userOfIdentity } from "@/lib/screenShare";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { weeredConfirm } from "../lib/confirm";
import CrewBadge from "./crew/CrewBadge";
import EmptyState from "./EmptyState";
import { onActivate } from "@/lib/a11y";
import { isMyOfficeRoom } from "@/lib/myOffice";
import { headCount } from "@/lib/people";

type Person = { id?: string; name?: string; handle?: string; role?: string };
const API_BASE = (process.env.NEXT_PUBLIC_API_BASE as string) || "https://api.weered.ca";

function normUser(u: any): Person {
  if (!u) return {};
  if (typeof u === "string") return { id: u, name: u };
  return {
    id: u.id ?? u.userId ?? u.uid,
    name: u.name ?? u.handle ?? u.username ?? u.displayName ?? u.id ?? "unknown",
    handle: u.handle ?? u.username,
    role: u.role ?? u.kind ?? u.badge,
  };
}

function normRole(r: any) { return String(r ?? "").toLowerCase(); }

function bestMyRole(ctx: any) {
  return String(ctx?.globalRole ?? ctx?.role ?? ctx?.me?.role ?? ctx?.me?.globalRole ?? "");
}

function canMod(role: string) {
  return ["owner", "mod", "moderator", "staff", "admin", "god", "support"].includes(normRole(role));
}
function canPromote(globalRole: string, roomRole: string) {
  const g = normRole(globalRole);
  const r = normRole(roomRole);
  return g === "god" || g === "staff" || g === "admin" || r === "owner";
}

function extractParticipants(ctx: any, roomId: string, liveUsers?: any[]): Person[] {
  const primary = liveUsers;
  if (Array.isArray(primary) && primary.length) return primary.map(normUser).filter(Boolean);
  const tries = [
    ctx?.presence?.rooms?.[roomId]?.users,
    ctx?.roomUsers?.[roomId],
    ctx?.currentRoom?.id === roomId ? ctx?.currentRoom?.members : null,
  ];
  for (const v of tries) {
    if (!v) continue;
    const arr = Array.isArray(v) ? v : Object.values(v);
    if (arr.length) return arr.map(normUser).filter(Boolean);
  }
  const me = ctx?.me ?? ctx?.user;
  return me ? [normUser(me)] : [];
}

function FriendsPanel() {
  const { openSheet } = useOverlay();
  const [friends, setFriends] = React.useState<any[]>([]);
  const [open, setOpen] = React.useState(true);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => { setMounted(true); }, []);

  async function load() {
    try {
      const t = localStorage.getItem("weered_token") || "";
      const r = await fetch(`${API_BASE}/friends`, { headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } });
      const j = await r.json();
      setFriends(Array.isArray(j?.friends) ? j.friends : []);
    } catch {}
  }

  React.useEffect(() => { if (mounted) void load(); }, [mounted]);
  React.useEffect(() => { if (!mounted) return; const t = setInterval(load, 60000); return () => clearInterval(t); }, [mounted]);

  if (!mounted || !friends.length) return null;

  const online  = friends.filter(f => f.online);
  const offline = friends.filter(f => !f.online);

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.5, letterSpacing: ".7px", textTransform: "uppercase", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          Friends · {online.length} Online
          {friends.some(f => (f.unreadCount ?? 0) > 0 || f.hasUnread || f.hasPendingDm) && (
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#f59e0b", boxShadow: "0 0 5px #f59e0b88" }} />
          )}
        </div>
        <button onClick={() => setOpen(o => !o)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 11 }}>{open ? "▲" : "▼"}</button>
      </div>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {online.map(f => {
            const hasUnread = (f.unreadCount ?? 0) > 0 || Boolean(f.hasUnread ?? f.hasPendingDm);
            const unreadCount = f.unreadCount ?? (hasUnread ? 1 : 0);
            const userId = String(f.id ?? f.userId ?? f.username ?? "");
            return (
              <div
                key={f.id}
                onClick={() => userId && openSheet("profile", { userId })}
                onKeyDown={onActivate(() => { userId && openSheet("profile", { userId }); })}
                tabIndex={0}
                role="button"
                style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 9, background: "var(--weered-room-surface)", border: "1px solid rgba(255,255,255,.06)", cursor: "pointer", transition: "background 0.12s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "var(--weered-room-surface-3)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "var(--weered-room-surface)"; }}
              >
                <div style={{ position: "relative", flexShrink: 0 }}>
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 5px #22c55e" }} />
                  {hasUnread && (
                    <span style={{
                      position: "absolute", top: -5, right: -5,
                      minWidth: 13, height: 13, borderRadius: 999,
                      background: "#f59e0b", border: "2px solid rgba(10,10,15,1)",
                      fontSize: 7, fontWeight: 900, color: "#000",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      padding: "0 1px", lineHeight: 1,
                    }}>
                      {unreadCount > 9 ? "9+" : unreadCount > 1 ? unreadCount : ""}
                    </span>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: hasUnread ? 700 : 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: hasUnread ? "rgba(243,244,246,1)" : "inherit" }}>
                    {f.name}
                  </div>
                  {f.roomName && (
                    <div style={{ fontSize: 10, opacity: 0.4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>
                      {f.roomName}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {offline.map(f => {
            const userId = String(f.id ?? f.userId ?? f.username ?? "");
            return (
              <div
                key={f.id}
                onClick={() => userId && openSheet("profile", { userId })}
                onKeyDown={onActivate(() => { userId && openSheet("profile", { userId }); })}
                tabIndex={0}
                role="button"
                style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 9, opacity: 0.4, cursor: "pointer" }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.opacity = "0.7"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.opacity = "0.4"; }}
              >
                <div style={{ width: 7, height: 7, borderRadius: "50%", background: "rgba(255,255,255,0.2)", flexShrink: 0 }} />
                <span style={{ fontSize: 12, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CrewPanel() {
  const { openSheet } = useOverlay();
  const [crews, setCrews] = React.useState<any[]>([]);
  const [open, setOpen] = React.useState(true);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => { setMounted(true); }, []);

  async function load() {
    try {
      const t = localStorage.getItem("weered_token") || "";
      const r = await fetch(`${API_BASE}/crews/mine`, { headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } });
      const j = await r.json();
      setCrews(Array.isArray(j?.crews) ? j.crews : []);
    } catch {}
  }

  React.useEffect(() => { if (mounted) void load(); }, [mounted]);
  React.useEffect(() => { if (!mounted) return; const t = setInterval(load, 60000); return () => clearInterval(t); }, [mounted]);

  if (!mounted || !crews.length) return null;

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.5, letterSpacing: ".7px", textTransform: "uppercase", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        Crew
        <button onClick={() => setOpen(o => !o)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 11 }}>{open ? "▲" : "▼"}</button>
      </div>
      {open && crews.map(crew => {
        const online = (crew.members || []).filter((m: any) => m.online);
        return (
          <div key={crew.id} style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, marginBottom: 4 }}>
              <span style={{ opacity: 0.6 }}>{crew.name}</span>
              {crew.tag && <CrewBadge crew={crew} size={11} />}
              <span style={{ opacity: 0.6 }}>· {online.length} online</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {(crew.members || []).map((m: any) => {
                const userId = String(m.userId ?? m.id ?? "");
                return (
                  <div
                    key={m.userId}
                    onClick={() => userId && openSheet("profile", { userId })}
                    onKeyDown={onActivate(() => { userId && openSheet("profile", { userId }); })}
                    tabIndex={0}
                    role="button"
                    style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 10px", borderRadius: 8, background: "var(--weered-room-surface)", border: "1px solid rgba(255,255,255,.06)", opacity: m.online ? 1 : 0.4, cursor: "pointer", transition: "background 0.12s" }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "var(--weered-room-surface-3)"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "var(--weered-room-surface)"; }}
                  >
                    <div style={{ width: 6, height: 6, borderRadius: "50%", background: m.online ? "#a78bfa" : "rgba(255,255,255,0.2)", boxShadow: m.online ? "0 0 5px #a78bfa" : "none", flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</div>
                      {m.online && m.roomName && (
                        <div style={{ fontSize: 10, opacity: 0.4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>
                          {m.roomName}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function RightRailRoom({ roomId }: { roomId: string }) {
  const { replaceTop } = useOverlay();
  const ctx = useWeered() as any;
  const liveUsers = useRoomUsers(roomId);

  const myGlobalRole    = useMemo(() => bestMyRole(ctx), [ctx]);
  const myRoomRole      = useMemo(() => String(ctx?.role ?? "member"), [ctx]);
  const allowed         = useMemo(() => canMod(myGlobalRole) || canMod(myRoomRole), [myGlobalRole, myRoomRole]);
  const canPromoteUsers = useMemo(() => canPromote(myGlobalRole, myRoomRole), [myGlobalRole, myRoomRole]);

  const people = useMemo(() => {
    const arr = extractParticipants(ctx, roomId, liveUsers);
    const seen = new Set<string>();
    return arr.filter(p => {
      const k = String(p.id ?? p.name ?? "");
      if (!k || seen.has(k)) return false;
      seen.add(k); return true;
    });
  }, [ctx, roomId, liveUsers]);

  const admin    = ctx?.admin ?? ctx?.adminByRoom?.[roomId] ?? null;
  const knocks   = useMemo((): Array<{ userId: string; name: string; ts: number }> => admin?.knocks ?? [], [admin]);
  const banned   = useMemo((): string[] => admin?.banned ?? [], [admin]);
  const muted    = useMemo((): string[] => admin?.muted  ?? [], [admin]);
  const auditLog = useMemo(() => (admin?.audit ?? []).slice().reverse().slice(0, 40), [admin]);
  // The Banned tab showed raw account ids: look up their names.
  const [bannedNames, setBannedNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const missing = banned.filter(id => !bannedNames[id]).slice(0, 20);
    if (!missing.length) return;
    let dead = false;
    void Promise.all(
      missing.map(id =>
        fetch(`${API_BASE}/profile/${encodeURIComponent(id)}`, { credentials: "include" })
          .then(r => r.json())
          .then(j => [id, String(j?.name || j?.usernameKey || id)] as const)
          .catch(() => [id, id] as const),
      ),
    ).then(pairs => { if (!dead) setBannedNames(prev => ({ ...prev, ...Object.fromEntries(pairs) })); });
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banned.join(",")]);

  const roomLabel = (() => {
    const n = ctx?.meta?.name || ctx?.metaByRoom?.[roomId]?.name;
    if (n && n !== roomId) return n;
    try { return decodeURIComponent(roomId || ""); } catch { return roomId || "unknown"; }
  })();

  const metaLocked = Boolean(ctx?.meta?.locked ?? false);
  const roomMeta = ctx?.metaByRoom?.[roomId] ?? ctx?.meta ?? null;
  const chatLocked = Boolean(roomMeta?.chatDisabled);
  const [lockedOverride, setLockedOverride] = useState<boolean | null>(null);
  const locked = lockedOverride ?? metaLocked;

  useEffect(() => {
    if (lockedOverride === null) return;
    if (metaLocked === lockedOverride) { setLockedOverride(null); return; }
    const t = setTimeout(() => setLockedOverride(null), 8000);
    return () => clearTimeout(t);
  }, [metaLocked, lockedOverride]);

  const [slowSec,      setSlowSec     ] = useState(0);
  useEffect(() => { setSlowSec(Number(roomMeta?.slowSec || 0)); }, [roomMeta?.slowSec]);
  const [selectedId,   setSelectedId  ] = useState("");
  const [confirm,      setConfirm     ] = useState<{ kind: string; userId: string; name: string } | null>(null);
  const [note,         setNote        ] = useState("");
  const [renameVal,    setRenameVal   ] = useState("");
  const [renaming,     setRenaming    ] = useState(false);
  const [tab,          setTab         ] = useState<"users"|"knocks"|"banned"|"audit">("users");
  const [showInvite,   setShowInvite  ] = useState(false);

  const selected = useMemo(
    () => (selectedId ? people.find(p => String(p.id ?? p.name ?? "") === selectedId) ?? null : null),
    [people, selectedId],
  );

  // Theirs is open, as far as this page can see: from outside the call it can't.
  const voice = useVoice();
  const watching = voice.connState === "connected" && callRoomId(voice.activeRoomId) === callRoomId(roomId);
  const micOpen = !watching || voice.tiles.some(t => userOfIdentity(t.identity) === selectedId && !t.isMuted);

  const copyText = useCallback(async (label: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setNote(`Copied ${label}`); }
    catch { setNote("Copy failed"); }
  }, []);

  const doAction = useCallback((kind: string, overrideId?: string) => {
    const targetId   = overrideId ?? String(selected?.id ?? selected?.name ?? "");
    const targetName = overrideId
      ? (people.find(p => p.id === overrideId)?.name ?? knocks.find(k => k.userId === overrideId)?.name ?? overrideId)
      : String(selected?.name ?? selected?.handle ?? targetId);

    if (!targetId && !["lock","unlock"].includes(kind)) { setNote("Pick someone in the list first."); return; }
    if (["kick","ban"].includes(kind)) { setConfirm({ kind, userId: targetId, name: targetName }); return; }

    try {
      if (kind === "mute")    ctx?.mute?.(targetId);
      if (kind === "unmute")  ctx?.unmute?.(targetId);
      if (kind === "promote") ctx?.promote?.(targetId);
      if (kind === "demote")  ctx?.demote?.(targetId);
      if (kind === "unban")   ctx?.unban?.(targetId);
      if (kind === "admit")   ctx?.admit?.(targetId);
      if (kind === "deny")    ctx?.deny?.(targetId);

      if (kind === "lock") {
        ctx?.lockRoom?.();
        setLockedOverride(true);
      }
      if (kind === "unlock") {
        ctx?.unlockRoom?.();
        setLockedOverride(false);
      }

      setNote(`${kind} → ${targetId ? targetName : "room"}`);
    } catch { setNote(`${kind} failed`); }
  }, [ctx, selected, people, knocks]);

  const confirmYes = useCallback(() => {
    if (!confirm) return;
    try {
      if (confirm.kind === "kick") ctx?.kick?.(confirm.userId);
      if (confirm.kind === "ban")  ctx?.ban?.(confirm.userId);
      setNote(`${confirm.kind} → ${confirm.name}`);
    } catch { setNote(`${confirm.kind} failed`); }
    setConfirm(null);
  }, [ctx, confirm]);

  const doRename = useCallback(async () => {
    const name = renameVal.trim();
    if (!name) return;
    setRenaming(true);
    try { ctx?.renameRoom?.(name); setNote(`Renamed to "${name}"`); setRenameVal(""); }
    catch { setNote("Rename failed."); }
    finally { setRenaming(false); }
  }, [ctx, renameVal]);

  const s = {
    section:    { marginTop: 10, borderRadius: 12, border: "1px solid rgba(255,255,255,.08)", background: "var(--weered-room-surface)", padding: "10px 12px" } as React.CSSProperties,
    label:      { fontSize: 11, fontWeight: 800, opacity: 0.8, letterSpacing: ".6px", textTransform: "uppercase" as const, marginBottom: 7, color: "rgba(243,244,246,.92)" },
    btn:        { padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,.16)", background: "rgba(255,255,255,.07)", fontSize: 12, fontWeight: 600, cursor: "pointer", color: "rgba(243,244,246,.95)" } as React.CSSProperties,
    btnPrimary: { padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(124,58,237,.30)", background: "rgba(124,58,237,.14)", fontSize: 11, cursor: "pointer", color: "var(--weered-room-accent-2)", fontWeight: 600 } as React.CSSProperties,
    btnGreen:   { padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(16,185,129,.30)",  background: "rgba(16,185,129,.10)",  fontSize: 11, cursor: "pointer", color: "rgb(167,243,208)" } as React.CSSProperties,
    btnRed:     { padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(239,68,68,.25)",   background: "rgba(239,68,68,.08)",   fontSize: 11, cursor: "pointer", color: "rgba(252,165,165,.90)" } as React.CSSProperties,
    input:      { width: "100%", padding: "7px 10px", borderRadius: 9, border: "1px solid rgba(255,255,255,.10)", background: "var(--weered-room-scrim-2)", fontSize: 12, color: "rgba(243,244,246,.90)", outline: "none", boxSizing: "border-box" as const },
    select:     { flex: 1, padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,.10)", background: "var(--weered-room-scrim-2)", fontSize: 11, color: "rgba(243,244,246,.90)", outline: "none" } as React.CSSProperties,
    tabBtn:     (active: boolean, alert?: boolean) => ({
      padding: "4px 10px", borderRadius: 6, fontSize: 10, fontWeight: 700, cursor: "pointer", letterSpacing: ".4px",
      border: active ? "1px solid rgba(124,58,237,.45)" : alert ? "1px solid rgba(245,158,11,.4)" : "1px solid rgba(255,255,255,.08)",
      background: active ? "rgba(124,58,237,.18)" : "transparent",
      color: active ? "#f3f4f6" : alert ? "rgb(253,230,138)" : "rgba(243,244,246,.72)",
    } as React.CSSProperties),
  };

  const statusColor = locked ? "rgba(245,158,11,.85)" : "rgba(16,185,129,.85)";
  const statusLabel = locked ? "LOCKED" : slowSec > 0 ? `SLOW ${slowSec}s` : "UNLOCKED";

  return (
    <div className="weered-rrr" style={{ fontSize: 13, color: "var(--weered-room-text)", padding: "14px 14px 20px" }}>

      <div style={{ marginBottom: 4, paddingRight: 60, display: "flex", alignItems: "center", gap: 10 }}>
        {/* Account menu (Log out / Profile / Settings). Shown only on narrow
            screens where the desktop rail-stack that normally carries it is
            hidden — otherwise phone users in a room have no logout path. */}
        <div className="weered-rrr-account" style={{ flexShrink: 0 }}>
          <LogoMenu />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="weered-rrr-title" style={{ fontWeight: 700, fontSize: 13 }}>Control Panel</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: 11, opacity: 0.55 }}>context: {roomLabel}</span>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".5px", padding: "2px 8px", borderRadius: 999, background: locked ? "rgba(245,158,11,.12)" : "rgba(16,185,129,.10)", border: `1px solid ${statusColor}40`, color: statusColor }}>
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 10 }}>
        <button style={s.btn} onClick={() => { const base = typeof window !== "undefined" ? window.location.origin : ""; void (copyText("link", `${base}/room/${encodeURIComponent(roomId)}`)); }}>Copy link</button>
        <button style={s.btn} onClick={() => copyText("id", roomId)}>Copy id</button>
        <button style={{ ...s.btn, gridColumn: "span 2", borderColor: "rgba(124,58,237,.30)", color: "var(--weered-room-accent-2)", background: "rgba(124,58,237,.08)" }} onClick={() => setShowInvite(true)}>Invite</button>
      </div>

      {allowed && (
        <details open style={{ marginTop: 10 }}>
          <summary style={{ listStyle: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 10, border: "1px solid rgba(167,139,250,.45)", background: "rgba(124,58,237,.18)", userSelect: "none" }}>
            <span className="weered-rrr-section-label" style={{ color: "rgb(233,220,255)", fontWeight: 800, fontSize: 11, letterSpacing: ".5px" }}>MODERATION</span>
            <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
              {knocks.length > 0 && (
                <span style={{ fontSize: 9, fontWeight: 900, background: "rgba(245,158,11,.85)", color: "#000", borderRadius: 5, padding: "1px 5px" }}>
                  {knocks.length} KNOCK{knocks.length > 1 ? "S" : ""}
                </span>
              )}
              <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 999, background: "rgba(167,139,250,.25)", border: "1px solid rgba(167,139,250,.45)", color: "rgb(233,220,255)", fontWeight: 700 }}>mod tools</span>
            </div>
          </summary>

          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>

            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              <button style={s.tabBtn(tab === "users")}  onClick={() => setTab("users")}>Users ({headCount(people)})</button>
              <button style={s.tabBtn(tab === "knocks", knocks.length > 0)} onClick={() => setTab("knocks")}>
                Knocks{knocks.length > 0 ? ` (${knocks.length})` : ""}
              </button>
              <button style={s.tabBtn(tab === "banned")} onClick={() => setTab("banned")}>Banned ({banned.length})</button>
              <button style={s.tabBtn(tab === "audit")}  onClick={() => setTab("audit")}>Audit</button>
            </div>

            {tab === "users" && (<>
              <div style={s.section}>
                <div style={s.label}>Pick someone</div>
                <div role="listbox" aria-label="People in this room" style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 210, overflowY: "auto" }}>
                  {people.filter(p => String(p.id ?? "") !== String(ctx?.me?.id ?? "") && String(p.id ?? "") !== "operator").length === 0 && (
                    <div style={{ fontSize: 12, opacity: 0.7, padding: "6px 2px" }}>Nobody else is here.</div>
                  )}
                  {people
                    .filter(p => String(p.id ?? "") !== String(ctx?.me?.id ?? "") && String(p.id ?? "") !== "operator")
                    .map((p, i) => {
                      const id = String(p.id ?? p.name ?? i);
                      const on = id === selectedId;
                      const role = String(p.role ?? "").toLowerCase();
                      return (
                        <button
                          key={id}
                          type="button"
                          role="option"
                          aria-selected={on}
                          onClick={() => setSelectedId(on ? "" : id)}
                          style={{
                            display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left",
                            padding: "7px 10px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600,
                            color: "#f3f4f6",
                            border: `1px solid ${on ? "rgba(167,139,250,.8)" : "rgba(255,255,255,.08)"}`,
                            background: on ? "rgba(124,58,237,.28)" : "rgba(255,255,255,.04)",
                          }}
                        >
                          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{String(p.name ?? id)}</span>
                          {(role === "owner" || role === "mod") && <span style={{ fontSize: 10, fontWeight: 800, color: "rgb(216,180,254)" }}>{role === "owner" ? "OWNER" : "MOD"}</span>}
                          {muted.includes(id)  && <span style={{ fontSize: 10, fontWeight: 800, color: "rgb(253,230,138)" }}>CHAT MUTED</span>}
                        </button>
                      );
                    })}
                </div>
                {selected && (
                  <div style={{ marginTop: 6, fontSize: 11, opacity: 0.65, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span>{String(selected.name ?? selected.id ?? "?")} {selected.role ? `· ${selected.role}` : ""}</span>
                    {muted.includes(String(selected.id ?? ""))  && <span style={{ fontSize: 9, background: "rgba(245,158,11,.18)", border: "1px solid rgba(245,158,11,.35)", borderRadius: 4, padding: "1px 5px", color: "rgb(253,230,138)" }}>CHAT MUTED</span>}
                    {banned.includes(String(selected.id ?? "")) && <span style={{ fontSize: 9, background: "rgba(239,68,68,.15)",  border: "1px solid rgba(239,68,68,.3)",  borderRadius: 4, padding: "1px 5px", color: "rgba(252,165,165,.9)" }}>BANNED</span>}
                  </div>
                )}
              </div>

              <div style={s.section}>
                <div style={s.label}>User actions</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                  {selected && muted.includes(String(selected?.id ?? ""))
                    ? <button style={s.btnGreen} onClick={() => doAction("unmute")}>Unmute chat</button>
                    : <button style={s.btn}      onClick={() => doAction("mute")} title="They can read the chat, not post">Mute chat</button>
                  }
                  <button
                    style={{ ...s.btn, opacity: selected && !micOpen ? 0.5 : 1 }}
                    disabled={!!selected && !micOpen}
                    title={micOpen ? "They can unmute when they want to speak" : "Their microphone is off already"}
                    onClick={() => {
                      if (!selected) { setNote("Pick someone in the list first."); return; }
                      ctx?.sendRaw?.({ type: "voice:mute", roomId, userId: String(selected.id ?? "") });
                      setNote(`Microphone muted for ${selected.name ?? "them"}. They can unmute when they want to speak.`);
                    }}
                  >Mute microphone</button>
                  <button style={s.btn}    onClick={() => doAction("kick")}>Kick</button>
                  <button style={s.btnRed} onClick={() => doAction("ban")}>Ban</button>
                  <button style={s.btn}    onClick={() => { const uid = String(selected?.id ?? ""); if (uid) replaceTop("profile", { userId: uid }); }}>View profile</button>
                  {canPromoteUsers && <>
                    <button style={s.btnPrimary} onClick={() => doAction("promote")}>Promote MOD</button>
                    <button style={s.btn}        onClick={() => doAction("demote")}>Demote</button>
                  </>}
                </div>

                {confirm && (
                  <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 9, background: "rgba(245,158,11,.10)", border: "1px solid rgba(245,158,11,.25)", fontSize: 12 }}>
                    <div style={{ marginBottom: 6 }}>Confirm <strong>{confirm.kind}</strong> for <strong>{confirm.name}</strong>?</div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button style={{ ...s.btnRed, flex: 1 }} onClick={confirmYes}>Yes, {confirm.kind}</button>
                      <button style={{ ...s.btn,    flex: 1 }} onClick={() => setConfirm(null)}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>

              <div style={s.section}>
                <div style={s.label}>Room</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                  <button style={locked ? s.btn : s.btnRed}   onClick={() => doAction("lock")}>🔒 Lock entry</button>
                  <button style={locked ? s.btnGreen : s.btn} onClick={() => doAction("unlock")}>🔓 Unlock entry</button>
                  <button
                    style={chatLocked ? s.btn : s.btnRed}
                    onClick={() => { ctx?.sendRaw?.({ type: "room:chat:lock", roomId }); setNote("Chat locked: only moderators can post."); }}
                  >💬 Lock chat</button>
                  <button
                    style={chatLocked ? s.btnGreen : s.btn}
                    onClick={() => { ctx?.sendRaw?.({ type: "room:chat:unlock", roomId }); setNote("Chat open."); }}
                  >💬 Open chat</button>
                  <button
                    style={{ ...s.btnRed, gridColumn: "span 2" }}
                    onClick={async () => {
                      const ok = await weeredConfirm({ title: "Clear all chat in this room?", body: "Every message gets wiped for everyone. This can't be undone.", confirmLabel: "Clear chat", destructive: true });
                      if (!ok) return;
                      try {
                        const t = localStorage.getItem("weered_token") || "";
                        const r = await fetch(`${API_BASE}/staff/room/clear-chat`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
                          body: JSON.stringify({ roomId }),
                        });
                        const j = await r.json();
                        setNote(j.ok ? "Chat cleared." : j.message || j.error || "Failed.");
                      } catch { setNote("Request failed."); }
                    }}
                  >Clear Chat</button>
                </div>
                <div style={{ marginTop: 8 }}>
                  <div style={{ ...s.label, marginBottom: 4 }}>Rename</div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input style={s.input} placeholder="New name…" value={renameVal} onChange={e => setRenameVal(e.target.value)} onKeyDown={e => e.key === "Enter" && doRename()} />
                    <button style={s.btn} onClick={doRename} disabled={renaming || !renameVal.trim()}>{renaming ? "…" : "OK"}</button>
                  </div>
                </div>
                <div style={{ marginTop: 8 }}>
                  <div style={{ ...s.label, marginBottom: 4 }}>Slow mode</div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {[0, 5, 10, 30, 60].map(sec => (
                      <button
                        key={sec}
                        style={{ ...(slowSec === sec ? s.btnPrimary : s.btn), flex: 1, padding: "6px 4px" }}
                        onClick={() => { ctx?.sendRaw?.({ type: "room:slow", roomId, seconds: sec }); setSlowSec(sec); setNote(sec ? `Slow mode: ${sec}s between messages.` : "Slow mode off."); }}
                      >{sec ? `${sec}s` : "Off"}</button>
                    ))}
                  </div>
                </div>
                {myRoomRole === "owner" && !isMyOfficeRoom(roomId) && ctx?.meta?.lobbyId !== roomId && (
                  <button
                    style={{ ...s.btnRed, width: "100%", marginTop: 8 }}
                    onClick={async () => {
                      const ok = await weeredConfirm({ title: "Close this room?", body: "Everyone in it is sent out, and the room goes with its whole chat. This can't be undone.", confirmLabel: "Close the room", destructive: true });
                      if (ok) ctx?.sendRaw?.({ type: "room:close", roomId });
                    }}
                  >Close this room</button>
                )}
              </div>
            </>)}

            {tab === "knocks" && (
              <div style={s.section}>
                <div style={s.label}>Waiting to enter ({knocks.length})</div>
                {knocks.length === 0
                  ? <EmptyState compact title="Nobody at the door." />
                  : <>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {knocks.map(k => (
                        <div key={k.userId} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", borderRadius: 9, background: "rgba(245,158,11,.06)", border: "1px solid rgba(245,158,11,.18)" }}>
                          <span style={{ fontSize: 12, fontWeight: 600, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{k.name}</span>
                          <button style={s.btnGreen} onClick={() => doAction("admit", k.userId)}>Admit</button>
                          <button style={s.btnRed}   onClick={() => doAction("deny",  k.userId)}>Deny</button>
                        </div>
                      ))}
                    </div>
                    <div style={{ display: "flex", gap: 5, marginTop: 6 }}>
                      <button style={{ ...s.btnGreen, flex: 1 }} onClick={() => knocks.forEach(k => doAction("admit", k.userId))}>Admit all</button>
                      <button style={{ ...s.btnRed,   flex: 1 }} onClick={() => knocks.forEach(k => doAction("deny",  k.userId))}>Deny all</button>
                    </div>
                  </>
                }
              </div>
            )}

            {tab === "banned" && (
              <div style={s.section}>
                <div style={s.label}>Banned ({banned.length})</div>
                {banned.length === 0
                  ? <EmptyState compact title="Nobody banned." />
                  : <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {banned.map(uid => (
                      <div key={uid} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 9, background: "rgba(239,68,68,.05)", border: "1px solid rgba(239,68,68,.14)" }}>
                        <span style={{ fontSize: 12, fontWeight: 600, flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{bannedNames[uid] || "…"}</span>
                        <button style={s.btnGreen} onClick={() => doAction("unban", uid)}>Unban</button>
                      </div>
                    ))}
                  </div>
                }
              </div>
            )}

            {tab === "audit" && (
              <div style={s.section}>
                <div style={s.label}>Recent actions</div>
                {auditLog.length === 0
                  ? <EmptyState compact title="No actions yet." hint="Mod actions show up here as they happen." />
                  : <div style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 300, overflowY: "auto" }}>
                    {auditLog.map((a: any) => (
                      <div key={a.id} style={{ padding: "5px 8px", borderRadius: 7, background: "var(--weered-room-hollow)", border: "1px solid rgba(255,255,255,.05)", fontSize: 11 }}>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <span style={{ fontFamily: "monospace", fontSize: 9, opacity: 0.4 }}>{new Date(a.ts).toLocaleTimeString()}</span>
                          <span style={{ fontWeight: 700, color: "rgba(167,139,250,.8)" }}>{a.type}</span>
                        </div>
                        <div style={{ opacity: 0.6, marginTop: 1 }}>
                          {a.actorName}{a.targetId ? ` → ${String(a.targetId).slice(0,12)}…` : ""}
                          {a.note ? ` "${a.note}"` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                }
              </div>
            )}

            {note && <div style={{ fontSize: 11, opacity: 0.65, padding: "2px" }}>{note}</div>}
          </div>
        </details>
      )}

      {allowed && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ listStyle: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,.08)", background: "var(--weered-room-surface)", userSelect: "none" }}>
            <span className="weered-rrr-section-label" style={{ color: "var(--weered-room-text-3)", fontWeight: 800, fontSize: 11, letterSpacing: ".5px" }}>VOICE</span>
            <span style={{ fontSize: 9, padding: "2px 7px", borderRadius: 999, background: "rgba(245,158,11,.12)", border: "1px solid rgba(245,158,11,.30)", color: "rgb(253,230,138)", fontWeight: 700 }}>
              {(ctx?.voiceByRoom?.[`room:${roomId}`]?.mode || ctx?.voiceByRoom?.[roomId]?.mode || "OPEN").toLowerCase()}
            </span>
          </summary>
          <div style={{ marginTop: 8, padding: "0 4px" }}>
            <VoiceQueueControls
              isOwner={canMod(myRoomRole) && myRoomRole === "owner" || canMod(myGlobalRole)}
              isMod={canMod(myRoomRole) || canMod(myGlobalRole)}
              voiceState={ctx?.voiceByRoom?.[`room:${roomId}`] || ctx?.voiceByRoom?.[roomId] || null}
              users={people}
              onSetMode={(m) => ctx?.setVoiceMode?.(m)}
              onApprove={(uid) => ctx?.approveSpeaker?.(uid)}
              onRevoke={(uid) => ctx?.revokeSpeaker?.(uid)}
              roomId={roomId}
            />
          </div>
        </details>
      )}

      {allowed && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ listStyle: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,.08)", background: "var(--weered-room-surface)", userSelect: "none" }}>
            <span className="weered-rrr-section-label" style={{ color: "var(--weered-room-text-3)", fontWeight: 800, fontSize: 11, letterSpacing: ".5px" }}>MODULES</span>
            {((ctx?.meta?.disabledModules as string[]) || []).length > 0 && (
              <span style={{ fontSize: 9, padding: "2px 7px", borderRadius: 999, background: "rgba(239,68,68,.12)", border: "1px solid rgba(239,68,68,.3)", color: "rgba(252,165,165,.9)", fontWeight: 700 }}>
                {((ctx?.meta?.disabledModules as string[]) || []).length} off
              </span>
            )}
          </summary>
          <div style={{ marginTop: 8, padding: "0 4px" }}>
            <RoomModulesEditor
              roomId={roomId}
              initial={{ disabledModules: (ctx?.meta?.disabledModules as string[]) || [] }}
            />
          </div>
        </details>
      )}

      {allowed && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ listStyle: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,.08)", background: "var(--weered-room-surface)", userSelect: "none" }}>
            <span className="weered-rrr-section-label" style={{ color: "var(--weered-room-text-3)", fontWeight: 800, fontSize: 11, letterSpacing: ".5px" }}>APPEARANCE</span>
            <span style={{ fontSize: 9, padding: "2px 7px", borderRadius: 999, background: "rgba(245,158,11,.12)", border: "1px solid rgba(245,158,11,.30)", color: "rgb(253,230,138)", fontWeight: 700 }}>owner</span>
          </summary>
          <div style={{ marginTop: 8, padding: "0 4px" }}>
            <RoomAppearanceEditor
              roomId={roomId}
              initial={{
                iconUrl: ctx?.meta?.iconUrl || "",
                bannerUrl: ctx?.meta?.bannerUrl || "",
                accentColor: ctx?.meta?.accentColor || "",
                description: ctx?.meta?.description || "",
              }}
            />
          </div>
        </details>
      )}

      {allowed && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ ...s.label, cursor: "pointer", listStyle: "none", padding: "5px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,.06)", opacity: 0.4 }}>
            debug tools
          </summary>
          <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 5 }}>
            <button style={s.btn} onClick={async () => {
              const snap = { roomId, myGlobalRole, myRoomRole, users: people.map(p => ({ id: p.id, name: p.name, role: p.role })), muted, banned, knocks: knocks.length };
              try { await navigator.clipboard.writeText(JSON.stringify(snap, null, 2)); setNote("Copied."); }
              catch { setNote("Copy failed."); }
            }}>Copy debug snapshot</button>
            <div style={{ fontSize: 11, opacity: 0.45 }}>
              globalRole: {myGlobalRole||"?"} · roomRole: {myRoomRole} · users: {people.length} · muted: {muted.length} · knocks: {knocks.length}
            </div>
          </div>
        </details>
      )}

      <FriendsPanel />

      <CrewPanel />

      {showInvite && (
        <InviteModal
          type="ROOM"
          targetId={roomId}
          targetName={ctx?.meta?.name || ctx?.metaByRoom?.[roomId]?.name || roomId}
          onClose={() => setShowInvite(false)}
        />
      )}
    </div>
  );
}

function RoomAppearanceEditor({
  roomId,
  initial,
}: {
  roomId: string;
  initial: { iconUrl: string; bannerUrl: string; accentColor: string; description: string };
}) {
  const [iconUrl, setIconUrl] = useState(initial.iconUrl || "");
  const [bannerUrl, setBannerUrl] = useState(initial.bannerUrl || "");
  const [accentColor, setAccentColor] = useState(initial.accentColor || "");
  const [description, setDescription] = useState(initial.description || "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  // The room's own values arrive after this mounts (and change when someone
  // saves): a field nobody is editing follows them, so it never shows blank
  // over a picture the room already has.
  const touched = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!touched.current.has("icon")) setIconUrl(initial.iconUrl || "");
    if (!touched.current.has("banner")) setBannerUrl(initial.bannerUrl || "");
    if (!touched.current.has("accent")) setAccentColor(initial.accentColor || "");
    if (!touched.current.has("desc")) setDescription(initial.description || "");
  }, [initial.iconUrl, initial.bannerUrl, initial.accentColor, initial.description]);

  const dirty =
    iconUrl !== (initial.iconUrl || "") ||
    bannerUrl !== (initial.bannerUrl || "") ||
    accentColor !== (initial.accentColor || "") ||
    description !== (initial.description || "");

  async function save() {
    setSaving(true); setMsg(null);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("weered_token") || "" : "";
      const r = await fetch(`${API_BASE}/rooms/${encodeURIComponent(roomId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        // Only what changed: a field left alone is never sent, so saving one
        // can't blank another.
        body: JSON.stringify({
          ...(iconUrl !== (initial.iconUrl || "") ? { iconUrl: iconUrl.trim() || null } : {}),
          ...(bannerUrl !== (initial.bannerUrl || "") ? { bannerUrl: bannerUrl.trim() || null } : {}),
          ...(accentColor !== (initial.accentColor || "") ? { accentColor: accentColor.trim() || null } : {}),
          ...(description !== (initial.description || "") ? { description } : {}),
        }),
      });
      const j = await r.json();
      if (j?.ok) {
        touched.current.clear();
        setMsg({ kind: "ok", text: "Saved." });
      }
      else setMsg({ kind: "err", text: j?.message || j?.error || "Save failed." });
    } catch { setMsg({ kind: "err", text: "Network error." }); }
    finally { setSaving(false); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div>
        <div style={{ fontSize: 10, opacity: 0.5, letterSpacing: ".5px", textTransform: "uppercase", marginBottom: 4 }}>Icon URL</div>
        <input
          value={iconUrl}
          onChange={e => { touched.current.add("icon"); setIconUrl(e.target.value); }}
          placeholder="https://…/icon.png"
          style={{ width: "100%", padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,.10)", background: "var(--weered-room-scrim-2)", fontSize: 11, color: "var(--weered-room-text-2)", outline: "none", boxSizing: "border-box", fontFamily: "monospace" }}
        />
      </div>
      <div>
        <div style={{ fontSize: 10, opacity: 0.5, letterSpacing: ".5px", textTransform: "uppercase", marginBottom: 4 }}>Banner URL</div>
        <input
          value={bannerUrl}
          onChange={e => { touched.current.add("banner"); setBannerUrl(e.target.value); }}
          placeholder="https://…/banner.jpg"
          style={{ width: "100%", padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,.10)", background: "var(--weered-room-scrim-2)", fontSize: 11, color: "var(--weered-room-text-2)", outline: "none", boxSizing: "border-box", fontFamily: "monospace" }}
        />
      </div>
      <div>
        <div style={{ fontSize: 10, opacity: 0.5, letterSpacing: ".5px", textTransform: "uppercase", marginBottom: 4 }}>Accent color</div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="color" value={accentColor && /^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : "#5800E5"} onChange={e => { touched.current.add("accent"); setAccentColor(e.target.value); }} style={{ width: 36, height: 28, borderRadius: 6, border: "1px solid rgba(255,255,255,.10)", background: "transparent", cursor: "pointer" }} />
          <input value={accentColor} onChange={e => { touched.current.add("accent"); setAccentColor(e.target.value); }} placeholder="#5800E5" style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,.10)", background: "var(--weered-room-scrim-2)", fontSize: 11, color: "var(--weered-room-text-2)", outline: "none", fontFamily: "monospace" }} />
          {accentColor && (<button type="button" onClick={() => { touched.current.add("accent"); setAccentColor(""); }} style={{ background: "none", border: "none", color: "rgba(255,255,255,.4)", fontSize: 10, cursor: "pointer" }}>clear</button>)}
        </div>
      </div>
      <div>
        <div style={{ fontSize: 10, opacity: 0.5, letterSpacing: ".5px", textTransform: "uppercase", marginBottom: 4 }}>Description</div>
        <textarea
          value={description}
          onChange={e => { touched.current.add("desc"); setDescription(e.target.value); }}
          rows={2}
          placeholder="What is this room about?"
          style={{ width: "100%", padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,.10)", background: "var(--weered-room-scrim-2)", fontSize: 12, color: "var(--weered-room-text-2)", outline: "none", boxSizing: "border-box", resize: "none" }}
        />
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <button type="button" disabled={!dirty || saving} onClick={save} style={{ padding: "6px 14px", borderRadius: 8, border: "1px solid rgba(245,158,11,.30)", background: "rgba(245,158,11,.10)", color: "rgb(253,230,138)", fontSize: 11, fontWeight: 700, cursor: !dirty || saving ? "default" : "pointer", opacity: !dirty || saving ? 0.4 : 1 }}>
          {saving ? "Saving…" : dirty ? "Save" : "Saved"}
        </button>
        {msg && <span style={{ fontSize: 10, color: msg.kind === "ok" ? "rgb(110,231,183)" : "rgba(252,165,165,.9)" }}>{msg.text}</span>}
      </div>
    </div>
  );
}

const TOGGLEABLE_MODULES: { id: string; label: string }[] = [
  { id: "voice", label: "Voice" }, { id: "youtube", label: "YouTube" }, { id: "twitch", label: "Twitch" },
  { id: "browser", label: "Browser" }, { id: "screen", label: "Screen" }, { id: "video", label: "Video" },
  { id: "article", label: "Article" }, { id: "fakeout", label: "FakeOut" }, { id: "poker", label: "Poker" },
  { id: "study", label: "Study" }, { id: "dnd", label: "D&D" }, { id: "destiny", label: "Destiny 2" },
  { id: "league", label: "LoL" }, { id: "fortnite", label: "Fortnite" }, { id: "cs2", label: "CS2" },
  { id: "dota2", label: "Dota 2" }, { id: "pubg", label: "PUBG" }, { id: "hq", label: "HQ" },
];

function RoomModulesEditor({
  roomId,
  initial,
}: {
  roomId: string;
  initial: { disabledModules: string[] };
}) {
  const [disabled, setDisabled] = useState<Set<string>>(() => new Set(initial.disabledModules || []));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  // Follow the room's own list when it arrives, or someone else changes it.
  const key = (initial.disabledModules || []).slice().sort((x, y) => x.localeCompare(y)).join(",");
  useEffect(() => {
    setDisabled(new Set(initial.disabledModules || []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // The modules this room actually offers (RoomCanvas publishes them); the
  // People tab is always on.
  const [offered, setOffered] = useState<{ id: string; label: string }[] | null>(null);
  useEffect(() => {
    const read = () => {
      const m = (window as any).__weeredRoomModules;
      if (m && m.roomId === roomId && Array.isArray(m.list))
        setOffered(m.list.filter((x: any) => x.id !== "voice"));
    };
    read();
    window.addEventListener("weered:room:modules", read);
    return () => window.removeEventListener("weered:room:modules", read);
  }, [roomId]);
  const list = offered ?? TOGGLEABLE_MODULES;

  // A click saves at once: the tab goes, or comes back, for everyone.
  async function toggle(mod: string) {
    const before = disabled;
    const next = new Set(disabled);
    if (next.has(mod)) next.delete(mod); else next.add(mod);
    setDisabled(next);
    setSaving(true); setMsg(null);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("weered_token") || "" : "";
      const r = await fetch(`${API_BASE}/rooms/${encodeURIComponent(roomId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ disabledModules: Array.from(next) }),
      });
      const j = await r.json();
      if (j?.ok) setMsg({ kind: "ok", text: next.has(mod) ? "Off for this room." : "On for this room." });
      else { setDisabled(before); setMsg({ kind: "err", text: j?.message || j?.error || "That didn't save." }); }
    } catch { setDisabled(before); setMsg({ kind: "err", text: "Network error." }); }
    finally { setSaving(false); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 10, opacity: 0.55, lineHeight: 1.4 }}>
        Switch a module off and its tab is gone from this room for everyone. Switch it back on any time.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
        {list.map(m => {
          const isOff = disabled.has(m.id);
          return (
            <button
              key={m.id}
              type="button"
              disabled={saving}
              aria-pressed={!isOff}
              onClick={() => void toggle(m.id)}
              style={{
                padding: "5px 8px",
                borderRadius: 6,
                fontSize: 11,
                fontFamily: "monospace",
                textAlign: "left",
                cursor: "pointer",
                border: `1px solid ${isOff ? "rgba(239,68,68,.35)" : "var(--weered-room-line-2)"}`,
                background: isOff ? "rgba(239,68,68,.08)" : "var(--weered-room-hollow)",
                color: isOff ? "rgba(252,165,165,.85)" : "rgba(243,244,246,.55)",
                display: "flex", alignItems: "center", gap: 6,
              }}
            >
              <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, border: "1px solid", borderColor: isOff ? "rgba(252,165,165,.6)" : "rgba(255,255,255,.2)", background: isOff ? "rgba(239,68,68,.4)" : "transparent" }} />
              <span style={{ flex: 1 }}>{m.label}</span>
              <span style={{ fontSize: 9, fontWeight: 800, opacity: 0.8 }}>{isOff ? "OFF" : "ON"}</span>
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        {msg && <span style={{ fontSize: 10, color: msg.kind === "ok" ? "rgb(110,231,183)" : "rgba(252,165,165,.9)" }}>{msg.text}</span>}
      </div>
    </div>
  );
}

function VoiceQueueControls({
  isOwner,
  isMod,
  voiceState,
  users,
  onSetMode,
  onApprove,
  onRevoke,
  roomId,
}: {
  roomId: string;
  isOwner: boolean;
  isMod: boolean;
  voiceState: { mode: "OPEN" | "QUEUED" | "LISTEN_ONLY"; queue: string[]; speakers: string[] } | null | undefined;
  users: any[];
  onSetMode: (m: "OPEN" | "QUEUED" | "LISTEN_ONLY") => void;
  onApprove: (userId: string) => void;
  onRevoke: (userId: string) => void;
}) {
  const mode = voiceState?.mode || "OPEN";
  const queue = voiceState?.queue || [];
  const speakers = voiceState?.speakers || [];
  const usersById = useMemo(() => {
    const m = new Map<string, any>();
    for (const u of users || []) m.set(String(u.id || ""), u);
    return m;
  }, [users]);
  if (!isOwner && !isMod) return null;
  // Who could go on the stage: everyone in the room not already on it.
  const audience = (users || []).filter((u: any) => {
    const id = String(u?.id || "");
    return id && !speakers.includes(id);
  });

  const MODES: { id: "OPEN" | "QUEUED" | "LISTEN_ONLY"; label: string; hint: string }[] = [
    { id: "OPEN",        label: "Open",   hint: "Anyone can speak" },
    { id: "QUEUED",      label: "Queued", hint: "Raise hand → mod approves" },
    { id: "LISTEN_ONLY", label: "Listen", hint: "Mods/owner only" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {/* A webinar in one click: the audience listens with mic and camera off
          (the voice server holds it, api lib/livekitAdmin.ts), raises a hand to
          speak, and asks in the Q&A (room/RoomQa.tsx). The host and moderators
          speak; presenters are added below. */}
      <button
        type="button"
        onClick={() => {
          onSetMode("QUEUED");
          try { window.dispatchEvent(new CustomEvent("weered:ws:send", { detail: { type: "qa:open", roomId, on: true } })); } catch {}
        }}
        title="Audience listens with mic and camera off, raises a hand to speak, and asks in Q&A"
        style={{ padding: "7px 10px", borderRadius: 8, textAlign: "left", cursor: "pointer", border: "1px solid rgba(56,189,248,.35)", background: mode === "QUEUED" ? "rgba(56,189,248,.14)" : "rgba(56,189,248,.06)", color: "rgb(186,230,253)" }}
      >
        <div style={{ fontSize: 11, fontWeight: 800 }}>{mode === "QUEUED" ? "Webinar is on" : "Run as a webinar"}</div>
        <div style={{ fontSize: 9, opacity: 0.7, marginTop: 2 }}>Audience listens, raises a hand to speak, asks in Q&amp;A</div>
      </button>
      {mode === "QUEUED" && audience.length > 0 && (
        <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{ fontSize: 10, opacity: 0.5, letterSpacing: ".5px", textTransform: "uppercase" }}>Add a presenter</span>
          <select
            value=""
            onChange={(e) => { if (e.target.value) onApprove(e.target.value); }}
            style={{ padding: "5px 6px", borderRadius: 6, border: "1px solid rgba(255,255,255,.10)", background: "var(--weered-room-hollow)", color: "inherit", fontSize: 11 }}
          >
            <option value="">Pick someone in the room…</option>
            {audience.map((u: any) => (
              <option key={String(u.id)} value={String(u.id)}>{u.name || u.username || String(u.id)}</option>
            ))}
          </select>
        </label>
      )}
      <div>
        <div style={{ fontSize: 10, opacity: 0.5, letterSpacing: ".5px", textTransform: "uppercase", marginBottom: 4 }}>Mode</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
          {MODES.map(m => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSetMode(m.id)}
                title={m.hint}
                style={{
                  padding: "5px 6px", borderRadius: 6,
                  fontSize: 10, fontWeight: 700, letterSpacing: ".4px",
                  textAlign: "left", cursor: "pointer",
                  border: active ? "1px solid rgba(245,158,11,.45)" : "1px solid rgba(255,255,255,.08)",
                  background: active ? "rgba(245,158,11,.12)" : "var(--weered-room-hollow)",
                  color: active ? "rgb(253,230,138)" : "rgba(243,244,246,.55)",
                }}
              >
                <div style={{ fontSize: 11 }}>{m.label}</div>
                <div style={{ fontSize: 9, opacity: 0.6, fontWeight: 500, lineHeight: 1.2, marginTop: 2 }}>{m.hint}</div>
              </button>
            );
          })}
        </div>
      </div>

      {mode !== "OPEN" && queue.length > 0 && (
        <div>
          <div style={{ fontSize: 10, opacity: 0.5, letterSpacing: ".5px", textTransform: "uppercase", marginBottom: 4 }}>Queue ({queue.length})</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {queue.map(uid => {
              const u = usersById.get(uid);
              return (
                <div key={uid} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderRadius: 6, border: "1px solid rgba(255,255,255,.06)", background: "var(--weered-room-hollow)", padding: "4px 8px" }}>
                  <span style={{ fontSize: 11, color: "var(--weered-room-text-3)", fontFamily: "monospace" }}>{u?.name || uid}</span>
                  <button type="button" onClick={() => onApprove(uid)} style={{ padding: "2px 8px", borderRadius: 5, border: "1px solid rgba(16,185,129,.3)", background: "rgba(16,185,129,.10)", color: "rgb(167,243,208)", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Approve</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mode !== "OPEN" && speakers.length > 0 && (
        <div>
          <div style={{ fontSize: 10, opacity: 0.5, letterSpacing: ".5px", textTransform: "uppercase", marginBottom: 4 }}>Speakers ({speakers.length})</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {speakers.map(uid => {
              const u = usersById.get(uid);
              return (
                <span key={uid} style={{ display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 999, border: "1px solid rgba(16,185,129,.25)", background: "rgba(16,185,129,.08)", padding: "2px 8px", fontSize: 10, color: "rgba(167,243,208,.85)" }}>
                  {u?.name || uid}
                  <button type="button" onClick={() => onRevoke(uid)} title="Revoke" style={{ background: "none", border: "none", color: "rgba(167,243,208,.6)", cursor: "pointer", marginLeft: 2 }}>×</button>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
