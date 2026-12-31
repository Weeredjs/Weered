"use client";

import { isMyOfficeRoom, useOfficeStatus } from "@/lib/myOffice";

/** A locked room's mark: a lock, or a no-entry sign when it's someone's office
 *  with its door set to Do not disturb. An icon, its words on hover (the
 *  "Locked" pill crowded the card). */
export default function LockBadge({ roomId, ownerId }: { roomId: string; ownerId?: string }) {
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
