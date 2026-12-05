"use client";

// The bar across the top of a member's own office (lib/myOffice.ts): whose
// office, their status and the door. The owner sets them right here; a visitor
// sees them. Only in an office, only on Reply All's hosts.
import { useEffect, useState } from "react";
import { useWeered } from "../WeeredProvider";
import { isProHost } from "@/lib/officeFloors";
import {
  DOOR_LABEL,
  isMyOfficeRoom,
  refreshStatuses,
  useMyOffice,
  useOfficeStatus,
} from "@/lib/myOffice";
import StatusDot from "./StatusDot";
import OfficeSettings from "./OfficeSettings";

export default function MyOfficeBar({ roomId }: { roomId: string }) {
  const [pro, setPro] = useState(false);
  useEffect(() => setPro(isProHost()), []);
  const on = pro && isMyOfficeRoom(roomId);
  const w = useWeered() as any;
  const me = w?.me?.id ? String(w.me.id) : "";
  const meta = w?.metaByRoom?.[roomId];
  const ownerId = String(meta?.ownerId || "");
  const mine = on && !!me && ownerId === me;
  const [office] = useMyOffice(mine);
  const theirs = useOfficeStatus(ownerId, on && !mine);
  const [open, setOpen] = useState(false);
  // Someone came in or left: the dot (Occupied, Available) catches up at once.
  const people = Number(meta?.count ?? 0);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(refreshStatuses, 700);
    return () => clearTimeout(t);
  }, [on, people]);
  if (!on || !meta) return null;

  // Whoever is at the door, for the owner to let in right here.
  const knocks: { userId: string; name: string }[] = mine
    ? (w?.adminByRoom?.[roomId]?.knocks || []).slice(-3)
    : [];
  const name = meta.name || "Office";
  const door = mine && office ? DOOR_LABEL[office.door] : meta.locked ? "Knock first" : "Open";
  return (
    <>
      <div className="ofc-office-bar" role="region" aria-label="Office status">
        <b>{name}</b>
        <StatusDot userId={ownerId} withLabel size={10} />
        {!mine && theirs?.state === "offline" && <span className="ofc-office-door">Out</span>}
        <span className="ofc-office-door">Door: {door}</span>
        {mine && office && (
          <button
            type="button"
            className="ofc-nav-edit"
            style={{ borderRadius: 999 }}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Done" : "Settings"}
          </button>
        )}
      </div>
      {knocks.length > 0 && (
        <div className="ofc-office-knocks" role="status">
          {knocks.map((k) => (
            <div key={k.userId} className="ofc-office-knock">
              <span>
                <b>{k.name || "Someone"}</b> is knocking
              </span>
              <button
                type="button"
                className="ofc-btn is-main"
                onClick={() => w?.admit?.(k.userId)}
              >
                Let in
              </button>
              <button type="button" className="ofc-btn" onClick={() => w?.deny?.(k.userId)}>
                Not now
              </button>
            </div>
          ))}
        </div>
      )}
      {mine && office && open && (
        <div className="ofc-office-pop">
          <OfficeSettings office={office} here={office.lobbyId} compact />
        </div>
      )}
    </>
  );
}
