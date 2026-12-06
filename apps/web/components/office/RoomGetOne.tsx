"use client";

// In a room on a firm's floor, a guest (someone on a pass: a client watching
// their broker present) sees "Get a floor like this" (GetOne.tsx). Members
// have the front desk's; nothing shows off Reply All's own hosts.

import React, { useEffect, useState } from "react";
import { useWeered } from "../WeeredProvider";
import { isGuestSession } from "@/lib/guestSession";
import { isProHost } from "@/lib/officeFloors";
import GetOne from "./GetOne";

export default function RoomGetOne() {
  const w = useWeered() as any;
  const [on, setOn] = useState(false);
  useEffect(() => setOn(isProHost() && isGuestSession()), []);
  const lobbyId = String(w?.currentLobbyId || "");
  if (!on || !lobbyId || lobbyId === "commons" || lobbyId === "lobby") return null;
  return <GetOne lobbyId={lobbyId} floating />;
}
