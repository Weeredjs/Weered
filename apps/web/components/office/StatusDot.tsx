"use client";

// A member's office status as a dot beside their name (lib/myOffice.ts):
// green Available, amber Occupied, red Busy or Do not disturb, grey Away.
// Only on Reply All's hosts, and only for members who have an office.
import { isProHost } from "@/lib/officeFloors";
import { STATE_COLOUR, useOfficeStatus } from "@/lib/myOffice";
import { useEffect, useState } from "react";

export default function StatusDot({
  userId,
  size = 9,
  withLabel = false,
  style,
}: {
  userId: string | null | undefined;
  size?: number;
  withLabel?: boolean;
  style?: React.CSSProperties;
}) {
  const [pro, setPro] = useState(false);
  useEffect(() => setPro(isProHost()), []);
  const s = useOfficeStatus(userId, pro);
  if (!pro || !s || s.state === "offline") return null;
  const dot = (
    <span
      aria-hidden={withLabel || undefined}
      role={withLabel ? undefined : "img"}
      aria-label={withLabel ? undefined : s.label}
      title={s.label}
      className={`ofc-status-dot is-${s.state}`}
      style={{
        display: "inline-block",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: "50%",
        background: STATE_COLOUR[s.state],
        boxShadow: "0 0 0 2px rgba(6,16,32,.85)",
        verticalAlign: "middle",
        ...(withLabel ? {} : style),
      }}
    />
  );
  if (!withLabel) return dot;
  return (
    <span
      className="ofc-status-tag"
      style={{ display: "inline-flex", alignItems: "center", gap: 6, ...style }}
    >
      {dot}
      <span style={{ fontSize: 12, opacity: 0.85 }}>{s.label}</span>
    </span>
  );
}
