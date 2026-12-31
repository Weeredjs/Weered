"use client";

// The call follows lib/callStaysHere.ts as you move around: on its room's page
// nothing changes; elsewhere in the same community a camera or screen share
// stops; anywhere else it hangs up. Run once, from the voice dock, which is on
// every page that has a call.
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { STEP_MS, UNSURE_MS, callPlace, callRoomId } from "@/lib/callStaysHere";
import { useVoice } from "./VoiceContext";

type Meta = Record<string, { lobbyId?: string | null } | undefined>;

export function useCallStaysHere(roomMeta?: Meta) {
  const voice = useVoice();
  const pathname = usePathname() || "";
  const live = voice.connState === "connected" || voice.connState === "connecting";
  const room = live ? callRoomId(voice.activeRoomId) : "";

  // The provider keys rooms as the server named them; the page may have them
  // escaped or prefixed.
  const byId = new Map<string, string | null | undefined>();
  for (const [k, v] of Object.entries(roomMeta || {})) if (v) byId.set(callRoomId(k), v.lobbyId);
  const lobbyOf = (r: string) => byId.get(callRoomId(r));
  // Rooms and lobbies are never rewritten (middleware.ts redirects to them),
  // so the address Next gives is the one in the browser.
  const place = room ? callPlace(pathname, room, lobbyOf) : "here";

  const act = useRef(voice);
  act.current = voice;

  useEffect(() => {
    if (!room || place === "here") return;
    const timers = [window.setTimeout(() => act.current.stopStreams(), STEP_MS)];
    if (place !== "nearby")
      timers.push(
        window.setTimeout(
          () => {
            // Still the same call: one started meanwhile is left alone.
            if (callRoomId(act.current.activeRoomId) === room) act.current.disconnect();
          },
          place === "away" ? STEP_MS : UNSURE_MS,
        ),
      );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [room, place, pathname]);
}
