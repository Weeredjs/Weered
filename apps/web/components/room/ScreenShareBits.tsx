"use client";
// The screen-share controls a room's stages share (lib/screenShare.ts has the
// rules, James 2026-12-12): the Share button, or a note where sharing can't
// happen; the host's "who can share" switch; the switch between two shares;
// and the host's "stop their share".
import React from "react";
import { useWeered } from "../WeeredProvider";
import { useVoice } from "../VoiceContext";
import { SHARE_NOTE, userOfIdentity, type ScreenPolicy } from "../../lib/screenShare";
import { callRoomId } from "../../lib/callStaysHere";

const STAFF = ["GOD", "STAFF", "SUPPORT"];
/** Is this room's call the one you're in? A room shows only its own call: it
 *  used to show the call you'd brought from elsewhere, and its buttons worked
 *  that call (James 2026-12-19, his office's share in a new room). */
export function useInThisCall(roomId?: string): boolean {
  const { connState, activeRoomId } = useVoice();
  if (!roomId) return connState !== "idle";
  return connState !== "idle" && !!activeRoomId && callRoomId(activeRoomId) === callRoomId(roomId);
}

/** Is this person a host of the room they're in, and the host's two actions. */
export function useShareRules(roomId: string) {
  const w = useWeered() as any;
  const meId = String(w?.me?.id || "");
  const role = String(w?.globalRole || w?.me?.globalRole || "USER").toUpperCase();
  const ownerId = String(w?.meta?.ownerId || "");
  const mods: string[] = Array.isArray(w?.meta?.mods) ? w.meta.mods.map(String) : [];
  // The owner and the room's moderators. (Staff are hosts on the server too;
  // their role isn't on anyone else's page, so they aren't marked here.)
  const isHostId = (identity: string) => {
    const id = userOfIdentity(identity);
    return !!id && (id === ownerId || mods.includes(id));
  };
  const isHost = !!meId && (isHostId(meId) || STAFF.includes(role));
  const send = (m: object) => {
    try {
      w?.sendRaw?.({ ...m, roomId });
    } catch {
      /* the socket is reconnecting: the host can press again */
    }
  };
  return {
    isHost,
    isHostId,
    setPolicy: (mode: ScreenPolicy) => send({ type: "voice:screen", mode }),
    stopShare: (identity: string) =>
      send({ type: "voice:unshare", userId: userOfIdentity(identity) }),
  };
}

const noteStyle: React.CSSProperties = {
  padding: "5px 10px",
  borderRadius: 8,
  fontSize: 11.5,
  fontWeight: 600,
  opacity: 0.55,
  whiteSpace: "nowrap",
  cursor: "help",
};

/**
 * The Share button, or why there isn't one: a phone can't share, and the host
 * may keep screens to the hosts. A share already running can always be stopped.
 */
export function ShareButton({
  onClick,
  style,
  onStyle,
  label = ["🖥 Share Screen", "🖥 Stop Share"],
  roomId,
}: {
  onClick: () => void;
  style: React.CSSProperties;
  onStyle?: React.CSSProperties;
  label?: [string, string];
  /** The room it's in: a share or a rule from another call doesn't count here. */
  roomId?: string;
}) {
  const voice = useVoice();
  const here = useInThisCall(roomId);
  const screenShareOn = here && voice.screenShareOn;
  const screenAllowed = !here || voice.screenAllowed;
  const { screenSupported } = voice;
  if (!screenShareOn && !screenSupported)
    return (
      <span style={noteStyle} title={SHARE_NOTE.phoneTitle}>
        {SHARE_NOTE.phone}
      </span>
    );
  if (!screenShareOn && !screenAllowed)
    return (
      <span style={noteStyle} title={SHARE_NOTE.hostsTitle}>
        {SHARE_NOTE.hosts}
      </span>
    );
  return (
    <button onClick={onClick} style={{ ...style, ...(screenShareOn ? onStyle : null) }}>
      {screenShareOn ? label[1] : label[0]}
    </button>
  );
}

/** The host's switch: anyone in the call may share, or only the hosts. */
export function HostShareSwitch({ roomId }: { roomId: string }) {
  const { connState, screenPolicy } = useVoice();
  const rules = useShareRules(roomId);
  const here = useInThisCall(roomId);
  if (!rules.isHost || !here || connState !== "connected") return null;
  return (
    <select
      aria-label="Who can share a screen"
      title="Who can share a screen in this call"
      value={screenPolicy}
      onChange={(e) => rules.setPolicy(e.target.value === "hosts" ? "hosts" : "all")}
      style={{
        padding: "4px 6px",
        borderRadius: 8,
        border: "1px solid rgba(255,255,255,.14)",
        background: "var(--weered-room-surface-3, rgba(255,255,255,.06))",
        color: "rgba(255,255,255,.8)",
        fontSize: 11.5,
        fontWeight: 600,
        cursor: "pointer",
      }}
    >
      <option value="all">Anyone can share</option>
      <option value="hosts">Only hosts can share</option>
    </select>
  );
}

const chip: React.CSSProperties = {
  padding: "3px 9px",
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,.2)",
  background: "rgba(0,0,0,.55)",
  color: "#fff",
  fontSize: 11,
  fontWeight: 700,
  cursor: "pointer",
  whiteSpace: "nowrap",
};

/**
 * Over the shared screen: whose it is, the other shares to switch to (for
 * this viewer only), and the host's "Stop their share" for a guest's screen.
 */
export function ShareSwitcher({
  roomId,
  shown,
  shares,
  onShow,
}: {
  roomId: string;
  shown: { identity: string; name: string; isLocal: boolean; isMuted?: boolean } | null;
  shares: { identity: string; name: string; isLocal: boolean }[];
  onShow: (identity: string) => void;
}) {
  const rules = useShareRules(roomId);
  if (!shown) return null;
  const others = shares.filter((s) => s.identity !== shown.identity);
  const canStop = rules.isHost && !shown.isLocal && !rules.isHostId(shown.identity);
  return (
    <div
      style={{
        position: "absolute",
        left: 8,
        bottom: 8,
        // Kept left: the room's chat can float over the stage's right side.
        right: 8,
        zIndex: 2,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 6,
        pointerEvents: "none",
      }}
    >
      <span style={{ ...chip, cursor: "default", pointerEvents: "auto" }}>
        {shown.isMuted && <span style={{ opacity: 0.5, marginRight: 4 }}>🔇</span>}
        {others.length ? "Showing " : ""}
        {shown.name}
        {shown.isLocal ? " (you)" : ""}
      </span>
      {canStop && (
        <button
          style={{
            ...chip,
            pointerEvents: "auto",
            borderColor: "rgba(239,68,68,.45)",
            color: "#fca5a5",
          }}
          onClick={() => rules.stopShare(shown.identity)}
          title="End this person's screen share for everyone"
        >
          Stop their share
        </button>
      )}
      {others.map((s) => (
        <button
          key={s.identity}
          style={{ ...chip, pointerEvents: "auto", background: "rgba(0,0,0,.35)" }}
          onClick={() => onShow(s.identity)}
          title={`Show ${s.isLocal ? "your" : `${s.name}'s`} screen instead (just for you)`}
        >
          Show {s.isLocal ? "yours" : s.name}
        </button>
      ))}
    </div>
  );
}
