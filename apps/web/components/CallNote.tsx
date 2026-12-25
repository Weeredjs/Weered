"use client";

// Notes about this device's part in a call that must reach the person on any
// page and any screen. The voice dock carries call notes on a computer, but
// on a phone it hides on the call's own room page (that page has its own
// buttons), so a phone there was told nothing. At a 12-21 office meeting a
// client's camera never came on with no word why, and the host's phone went
// quiet for his computer without saying so.
import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export const AWAY_NOTE = "Your sound is on your other device. Unmute here to use this one.";

/** Is this the call's own room page? (The voice dock hides there on a phone.) */
export function onCallPage(path: string, activeRoomId: string | null): boolean {
  if (!activeRoomId || !path.startsWith("/room/")) return false;
  try {
    return decodeURIComponent(path.split("/")[2] || "") === activeRoomId;
  } catch {
    return false;
  }
}

export default function CallNote({
  note,
  onClose,
  away,
  activeRoomId,
}: {
  /** Why the mic or camera didn't start (lib/mediaHelp.ts); "" for none. */
  note: string;
  onClose: () => void;
  /** Another of this person's devices has the call's sound. */
  away: boolean;
  activeRoomId: string | null;
}) {
  const path = usePathname() || "";
  const [hideAway, setHideAway] = useState(false);
  useEffect(() => setHideAway(false), [away]);
  const showAway = away && !hideAway && onCallPage(path, activeRoomId);
  if (!note && !showAway) return null;
  return (
    <div className="weered-afloat weered-callnote">
      <style>{CALL_NOTE_CSS}</style>
      {note && (
        <div className="wcn-row" role="alert">
          <span>{note}</span>
          <button type="button" onClick={onClose} aria-label="Dismiss">
            {"×"}
          </button>
        </div>
      )}
      {showAway && (
        <div className="wcn-row wcn-away" role="status" aria-live="polite">
          <span>{AWAY_NOTE}</span>
          <button type="button" onClick={() => setHideAway(true)} aria-label="Dismiss">
            {"×"}
          </button>
        </div>
      )}
    </div>
  );
}

// The away note is for phones only: on a computer the voice dock shows it.
const CALL_NOTE_CSS = `
.weered-callnote{position:fixed;top:calc(10px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);width:min(440px,calc(100vw - 24px));z-index:9992;display:flex;flex-direction:column;gap:6px;pointer-events:none}
.weered-callnote .wcn-row{pointer-events:auto;display:flex;align-items:flex-start;gap:10px;padding:10px 14px;border-radius:8px;border:1px solid #C0533F;background:rgba(122,32,20,.95);color:#FBEDE6;font-size:14px;line-height:1.45;box-shadow:0 8px 24px rgba(0,0,0,.4)}
.weered-callnote .wcn-row span{flex:1}
.weered-callnote .wcn-row button{border:none;background:none;color:inherit;font-size:20px;line-height:1;cursor:pointer;padding:0 2px;min-width:28px;min-height:28px}
.weered-callnote .wcn-away{display:none;border-color:rgba(253,230,138,.45);background:rgba(14,13,20,.97);color:#fde68a}
@media (max-width:767px){.weered-callnote .wcn-away{display:flex}}
`;
