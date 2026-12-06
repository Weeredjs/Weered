"use client";

import { useEffect, useState } from "react";
import FlairBadge from "../FlairBadge";
import CrewBadge, { type CrewLook } from "../crew/CrewBadge";
import { useEquippedFlair } from "../../lib/useEquippedFlair";
import { API } from "./chatShared";
import { usePersonCard, useProHost } from "../office/useOffice";

export function ChatFlair({ userId, size = "sm" }: { userId: string; size?: "sm" | "md" | "lg" }) {
  const f = useEquippedFlair(userId);
  if (!f || f.kind !== "BADGE") return null;
  return <FlairBadge flair={f} size={size} />;
}

// The crew badge beside a name in chat and the member list: the crew's tag on its
// plate (crew/CrewBadge.tsx), never its logo squeezed into a square.
export type CrewFlairData = CrewLook | null;
const crewFlairCache = new Map<string, CrewFlairData>();
const crewFlairInflight = new Map<string, Promise<void>>();

export function CrewFlair({ userId, size = 13 }: { userId: string; size?: number }) {
  // On Reply All the badge beside a name is the firm, not a team (James
  // 2026-12-06: "it should be your firm as you can be in multiple teams").
  const pro = useProHost();
  return pro ? (
    <FirmFlair userId={userId} size={size} />
  ) : (
    <TeamFlair userId={userId} size={size} />
  );
}

/** The firm whose floor confirmed them, ticked. Nothing for a firm only typed:
 *  the badge is the firm's word, not theirs. */
function FirmFlair({ userId, size }: { userId: string; size: number }) {
  const c = usePersonCard(userId);
  if (!c.confirmed || !c.firm) return null;
  return (
    <span
      title={`${c.firm} · Confirmed by the firm`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        maxWidth: 150,
        padding: "0 6px",
        borderRadius: 4,
        border: "1px solid rgba(239,159,39,.45)",
        background: "rgba(239,159,39,.1)",
        color: "#F6C36A",
        fontSize: Math.max(9, size - 3),
        fontWeight: 700,
        lineHeight: `${size + 2}px`,
        verticalAlign: "middle",
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{c.firm}</span>
      <span aria-label="Confirmed by the firm">✓</span>
    </span>
  );
}

function TeamFlair({ userId, size }: { userId: string; size: number }) {
  const [flair, setFlair] = useState<CrewFlairData | undefined>(() =>
    crewFlairCache.has(userId) ? crewFlairCache.get(userId)! : undefined,
  );
  useEffect(() => {
    if (flair !== undefined) return;
    if (!userId) return;
    if (document.documentElement.hasAttribute("data-pro-host")) return;
    const existing = crewFlairInflight.get(userId);
    if (existing) {
      void existing.then(() => setFlair(crewFlairCache.get(userId) ?? null));
      return;
    }
    const token = (typeof window !== "undefined" ? localStorage.getItem("weered_token") : "") || "";
    const p = fetch(`${API}/profile/${encodeURIComponent(userId)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((j) => {
        const pc = j?.primaryCrew;
        crewFlairCache.set(
          userId,
          pc
            ? {
                tag: String(pc.tag || ""),
                name: String(pc.name || ""),
                accentColor: pc.accentColor || null,
                tagShape: pc.tagShape || null,
              }
            : null,
        );
      })
      .catch(() => {
        crewFlairCache.set(userId, null);
      })
      .finally(() => {
        crewFlairInflight.delete(userId);
        setFlair(crewFlairCache.get(userId) ?? null);
      });
    crewFlairInflight.set(userId, p);
  }, [userId, flair]);
  if (!flair) return null;
  return <CrewBadge crew={flair} size={size} />;
}
