"use client";

// The way in from Reply All's own pages (NetShell.tsx). For a visitor, the
// sign-in door. Someone already in opened Tools or About from the Menu, and
// "Sign in or join" read as being put out of the app with no way back (Kaisa
// 2026-12-14): for them it's the way back, first in the row.
import Link from "next/link";
import { useEffect, useState } from "react";
import { guestLobbyId } from "@/lib/guestSession";
import { whoIsHere } from "@/lib/hasAccount";

export default function NetDoor() {
  const [back, setBack] = useState("");
  useEffect(() => {
    const who = whoIsHere();
    if (who === "account") setBack("/lobby/commons");
    else if (who === "guest") {
      const floor = guestLobbyId("");
      if (floor) setBack(`/lobby/${encodeURIComponent(floor)}`);
    }
  }, []);
  if (back)
    return (
      <Link className="net-cta net-back" href={back}>
        ← Back to {back === "/lobby/commons" ? "the Commons" : "your visit"}
      </Link>
    );
  // Accounts only (James 2026-12-05): in is through the sign-in door.
  return (
    <Link className="net-cta" href="/login?next=%2Flobby%2Fcommons">
      Sign in or join
    </Link>
  );
}
