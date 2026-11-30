"use client";

// What every page of a floor has on the office's own host, whichever of its
// tabs is showing: the wire's ticker in the tab row, and the floor's own
// colours on the page (a firm's base and accent; anywhere else the visitor's
// look). A lobby page places it without asking where it is: off the office's
// host it draws nothing and asks for nothing.

import React from "react";
import { usePathname } from "next/navigation";
import { guestLobbyId } from "@/lib/guestSession";
import { useFloorLook, useFloors, useProHost } from "./useOffice";
import WireTicker from "./WireTicker";

export default function FloorTicker() {
  const pro = useProHost();
  const pathname = usePathname() || "";
  const floors = useFloors(pro);
  const id = pro ? guestLobbyId(pathname) : "";
  useFloorLook((pro && floors?.find((f) => f.id === id)) || null, pro);
  return pro ? <WireTicker /> : null;
}
