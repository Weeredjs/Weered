"use client";

import React from "react";
import Link from "next/link";
import { useWeered } from "../WeeredProvider";
import { guestLobbyId, guestRoomId, isGuestSession } from "../../lib/guestSession";
import { isMyOfficeRoom } from "../../lib/myOffice";
import { isProHost } from "../../lib/officeFloors";
import { refusal, type Refused } from "../../lib/roomRefusal";

/**
 * The screen shown when a room refuses entry, saying WHY.
 *
 * It used to say "A moderator declined your request" for every refusal. That is
 * true only of a declined knock. A level-gated room (Room.minLevel: a crew room,
 * a staff room) refuses without any moderator involved, and blaming one tells
 * the visitor someone looked at them and said no, which did not happen.
 *
 * At someone's office a "Not now" isn't a refusal at all: the host is busy, and
 * the client at the door is asked to give it a few minutes and can knock again
 * from here (2027-01-01).
 *
 * Extracted from RoomCanvas, which sits at the file-size tripwire. The words are
 * in lib/roomRefusal.ts.
 */

/** Back to where they came from; in a tab of its own (a link from an e-mail)
 *  there is nowhere to go back to, and the button did nothing. */
export function goBack() {
  if (!guestRoomId() && window.history.length > 1) return window.history.back();
  const floor = isGuestSession() ? guestLobbyId(window.location.pathname) : "";
  window.location.assign(
    guestRoomId() ? "/foyer" : floor ? `/lobby/${encodeURIComponent(floor)}` : "/home",
  );
}

export default function RoomDenied({ roomIds }: { roomIds: string[] }) {
  const w: any = useWeered();
  const info: Refused = roomIds.map((id) => w?.deniedByRoom?.[id]).find(Boolean) || {};
  const pro = isProHost();
  const room = roomIds.map((id) => String(id || "").replace(/^room:/, "")).find(Boolean) || "";
  const said = refusal(info, {
    lobby: w?.meta?.lobbyName ? String(w.meta.lobbyName) : pro ? "this floor" : "this community",
    office: isMyOfficeRoom(room),
    pro,
    guest: isGuestSession(),
  });
  const btn: React.CSSProperties = {
    padding: "8px 20px",
    borderRadius: 9,
    fontSize: 13,
    cursor: "pointer",
  };
  const main: React.CSSProperties = {
    ...btn,
    background: "color-mix(in srgb, var(--weered-room-accent, #7c3aed) 28%, transparent)",
    border: "1px solid color-mix(in srgb, var(--weered-room-accent, #7c3aed) 65%, transparent)",
    color: "rgba(255,255,255,0.95)",
    fontWeight: 700,
  };
  const page = said.page && info.lobbyId ? `/lobby/${encodeURIComponent(info.lobbyId)}` : "";
  const plain: React.CSSProperties = {
    ...btn,
    background: "rgba(255,255,255,0.06)",
    border: "1px solid rgba(255,255,255,0.16)",
    color: "rgba(255,255,255,0.75)",
  };

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 200,
        background: "rgba(10,10,18,0.92)",
        backdropFilter: "blur(12px)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
      }}
    >
      <div style={{ fontSize: 40 }}>{said.icon || "🚫"}</div>
      <div style={{ textAlign: "center", maxWidth: 360 }} role="status">
        <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>{said.title}</div>
        <div style={{ fontSize: 13, opacity: 0.75, lineHeight: 1.5 }}>{said.body}</div>
      </div>
      <div
        style={{
          display: "flex",
          gap: 10,
          marginTop: 8,
          flexWrap: "wrap",
          justifyContent: "center",
        }}
      >
        {said.again && (
          <button type="button" onClick={() => w?.join?.(room)} style={main}>
            {said.again}
          </button>
        )}
        {page && (
          <Link href={page} style={{ ...main, textDecoration: "none" }}>
            {said.page}
          </Link>
        )}
        <button
          type="button"
          onClick={goBack}
          style={
            said.again || page
              ? plain
              : {
                  ...btn,
                  background: "rgba(239,68,68,0.1)",
                  border: "1px solid rgba(239,68,68,0.3)",
                  color: "rgba(252,165,165,0.9)",
                }
          }
        >
          Go back
        </button>
      </div>
    </div>
  );
}
