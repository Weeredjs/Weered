"use client";

// A floor's own colours go with a visitor through the whole of it on the
// office's host: its page, every tab of it, and each of its rooms (James
// 2026-10-31, of Weered's lobbies: "The theme should change for the entire
// space, both rails and rooms as well"). Anywhere else on the host the page
// wears the visitor's own look. Mounted once, by RootFrame; off the office's
// host it does nothing and asks for nothing.

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { guestLobbyId } from "@/lib/guestSession";
import { useWeered } from "../WeeredProvider";
import { useFloorLook, useFloors, useProHost } from "./useOffice";

export default function FloorLook() {
  const pro = useProHost();
  const pathname = usePathname() || "";
  const ctx: any = useWeered();
  const onFloor = pathname.startsWith("/lobby/");
  const inRoom = pathname.startsWith("/room/");
  // A room says which floor it is on a moment after it opens: until then it
  // keeps the colours of the floor the visitor walked in from.
  const last = useRef("");
  const named = !pro
    ? ""
    : inRoom
      ? String(ctx?.currentLobbyId || "")
      : onFloor
        ? guestLobbyId(pathname)
        : "";
  if (named) last.current = named;
  else if (!inRoom) last.current = "";
  const id = named || (inRoom ? last.current : "");
  const floors = useFloors(pro && (onFloor || inRoom));
  const floor = (id && floors?.find((f) => f.id === id)) || null;
  useFloorLook(floor, pro);
  // Which kind of floor the page is part of, for the stylesheet: a floor's
  // rooms are dressed as part of it (components/office/floorCss.ts).
  const space = floor ? floor.kind : "";
  useEffect(() => {
    if (!space) return;
    const d = document.documentElement;
    d.setAttribute("data-office-space", space);
    return () => d.removeAttribute("data-office-space");
  }, [space]);
  return null;
}
