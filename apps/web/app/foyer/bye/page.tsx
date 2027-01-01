"use client";

// Where a client at the office's door ends up when they press Leave
// (components/room/RoomCanvas.tsx): a plain goodbye, and the way back in while
// their visit lasts. They used to land on the floor the office is on, which
// their pass for one office doesn't open. Bare like the door itself
// (components/RootFrame.tsx).

import React, { useEffect, useState } from "react";
import { guestRoomId } from "@/lib/guestSession";
import { visitorName } from "@/lib/officeFloors";
import { OFFICE_FIRM } from "@/lib/owner";

export default function OfficeGoodbye() {
  const [name, setName] = useState("");
  const [back, setBack] = useState("/foyer");
  useEffect(() => {
    const room = guestRoomId();
    setName(room ? visitorName() : "");
    setBack(room ? `/room/${encodeURIComponent(room)}` : "/foyer");
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        padding: 24,
        textAlign: "center",
        background: "#0A1D35",
        color: "rgba(236,242,250,.95)",
        fontFamily: "'Segoe UI',Inter,system-ui,-apple-system,sans-serif",
      }}
    >
      <div
        style={{
          fontSize: 10.5,
          letterSpacing: ".16em",
          textTransform: "uppercase",
          color: "rgba(163,180,202,.8)",
        }}
      >
        {OFFICE_FIRM}
      </div>
      <h1
        style={{
          margin: 0,
          fontFamily: "Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif",
          fontSize: 28,
          fontWeight: 400,
        }}
      >
        Thanks for coming by{name ? `, ${name}` : ""}
      </h1>
      <p style={{ margin: 0, fontSize: 14, color: "rgba(163,180,202,.9)", lineHeight: 1.5 }}>
        You&apos;ve left the office. You can close this page.
      </p>
      <a
        href={back}
        style={{
          marginTop: 8,
          padding: "9px 20px",
          borderRadius: 9,
          border: "1px solid rgba(217,184,120,.5)",
          color: "#D9B878",
          fontSize: 13.5,
          textDecoration: "none",
        }}
      >
        Go back in
      </a>
    </main>
  );
}
