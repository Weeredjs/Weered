"use client";

// What every page of a floor has on the office's own host, whichever of its
// tabs is showing: the wire's ticker in the tab row. (The floor's colours are
// components/office/FloorLook.tsx, which follows the visitor into its rooms.)
// A lobby page places it without asking where it is: off the office's host it
// draws nothing and asks for nothing.

import React from "react";
import { usePathname } from "next/navigation";
import { useProHost } from "./useOffice";
import WireTicker from "./WireTicker";

export default function FloorTicker() {
  const pro = useProHost();
  // Each floor reads its own trade's wire (James 2026-12-06, "Get one").
  const floor = (usePathname() || "").match(/^\/lobby\/([A-Za-z0-9_-]{1,64})/)?.[1] || "";
  return pro ? <WireTicker floor={floor} /> : null;
}
