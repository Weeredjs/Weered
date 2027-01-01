"use client";

// What happens at a room's door, for a screen reader: waiting, and being let
// in. The page only drew it, and the call starts by itself the moment a client
// is let in, so they could be on air without knowing (2027-01-01). Being turned
// away is said by the page that says why (RoomDenied.tsx).
import React, { useEffect, useRef, useState } from "react";
import { isProHost } from "@/lib/officeFloors";
import { readPick } from "./PreJoin";

export default function DoorSays({ status }: { status: string }) {
  const [said, setSaid] = useState("");
  const knocked = useRef(false);
  useEffect(() => {
    if (status === "knocking") {
      knocked.current = true;
      return setSaid("You knocked. They've been told you're at the door.");
    }
    if (status === "joined" && knocked.current)
      setSaid(
        isProHost()
          ? `You've been let in. You're joining the call with your microphone ${readPick().mic ? "on" : "off"}.`
          : "You've been let in.",
      );
    else setSaid("");
    knocked.current = false;
  }, [status]);
  return (
    <p className="sr-only" role="status">
      {said}
    </p>
  );
}
