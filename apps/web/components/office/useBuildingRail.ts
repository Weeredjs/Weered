"use client";

// What the left rail shows on the office's own host (James 2026-11-30: "start
// migrating Weered back into it. Rails."): the building's floors as its way
// round, and what each person on this floor does, by their name. Kept out of
// components/LeftRail.tsx, which is at its size limit.

import { founderDoor } from "@/lib/officeFloors";
import { useFloors, usePeopleCards, useProHost } from "./useOffice";

export type RailLink = {
  href: string;
  label: string;
  icon: string;
  active: boolean;
  onClick: any;
  key: string;
};

export function useBuildingRail(
  users: unknown,
  pathname: string | null | undefined,
): { pro: boolean; buildingNav: RailLink[]; cards: Record<string, string> } {
  const pro = useProHost();
  const floors = useFloors(pro);
  const cards = usePeopleCards(
    pro ? (Array.isArray(users) ? users : []).map((u: any) => String(u?.id || "")) : [],
  );
  // The floors in the directory's order, with who is on each, then the
  // advisory office.
  const james = floors ? founderDoor() : null;
  const buildingNav: RailLink[] = [
    ...(floors || []).map((f) => ({
      href: `/lobby/${f.id}`,
      label: f.here > 0 ? `${f.name} · ${f.here}` : f.name,
      icon: f.kind === "commons" ? "⌂" : "▤",
      active: pathname === `/lobby/${f.id}`,
      onClick: undefined as any,
      key: `floor-${f.id}`,
    })),
    ...(james
      ? [
          {
            href: james,
            label: "James Stirling's office",
            icon: "☰",
            active: pathname === james,
            onClick: undefined as any,
            key: "advisory",
          },
        ]
      : []),
  ];
  return { pro, buildingNav, cards };
}
