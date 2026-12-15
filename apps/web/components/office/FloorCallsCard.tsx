"use client";

// The floor's calls to make, from its front desk: the same list the room shows
// (room/RoomCalls.tsx), for after the session.
import { useEffect } from "react";
import CallList, { type Calls } from "./CallList";
import Portal from "./Portal";

export default function FloorCallsCard({
  lobbyId,
  floorName,
  calls,
  onChange,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  calls: Calls;
  onChange: (c: Calls) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <Portal>
      <div
        className="ofc-fcv"
        role="dialog"
        aria-modal="true"
        aria-label="Calls to make"
        onClick={onClose}
      >
        <style>{CSS}</style>
        <div onClick={(e) => e.stopPropagation()}>
          <button type="button" className="ofc-fcv-x" aria-label="Close" onClick={onClose}>
            ×
          </button>
          <h2>Calls to make</h2>
          <p>
            People who asked {floorName} to call them. To offer it, open a room, press Calls, and
            turn it on for the guests there. Each one is deleted after 12 months, or when you take
            it off.
          </p>
          <CallList lobbyId={lobbyId} floorName={floorName} calls={calls} onChange={onChange} />
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
.ofc-fcv{position:fixed;inset:0;z-index:9100;background:rgba(4,12,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:60px 14px 16px}
.ofc-fcv > div{position:relative;width:min(520px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:20px;border-radius:14px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.ofc-fcv h2{margin:0 0 6px;font-size:20px}
.ofc-fcv p{margin:0 0 10px;font-size:13.5px;line-height:1.5;color:rgba(214,226,240,.9)}
.ofc-fcv-x{position:absolute;top:10px;right:12px;background:none;border:none;color:rgba(170,186,206,.9);font-size:22px;line-height:1;cursor:pointer}
`;
