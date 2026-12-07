"use client";

// Back from LinkedIn or Google (api routes/officeAuth.ts): the session is the
// cookie the server just set on this host. This page keeps who signed in where
// the rest of the app reads it, forgets any visit as a guest, and goes on to
// the floor they were headed for. Like the door, it wears none of Weered's
// frame (components/RootFrame.tsx leaves /foyer/* bare).

import React, { useEffect, useState } from "react";

const FLOOR = /^\/(lobby|room)\/[A-Za-z0-9_-]{1,64}$|^\/claim\/[A-Za-z0-9_-]{20,40}$/;

export default function OfficeWelcome() {
  const [name, setName] = useState("");
  // Signed in on Reply All's own name, the welcome is Reply All's (2026-12-04).
  const [house, setHouse] = useState("");
  useEffect(() => {
    setHouse(
      /(^|\.)replyall\.group$/i.test(window.location.hostname)
        ? "Reply All"
        : "East Coast Employee Benefits",
    );
    let to = "/foyer";
    try {
      const q = new URLSearchParams(window.location.search);
      const user = JSON.parse(q.get("user") || "null");
      if (user && typeof user.id === "string" && typeof user.name === "string") {
        localStorage.setItem("weered_user", JSON.stringify({ id: user.id, name: user.name }));
        localStorage.removeItem("weered_guest_lobby");
        localStorage.removeItem("weered:role");
        setName(user.name);
        const want = q.get("to") || "";
        to = FLOOR.test(want) ? want : "/";
      }
    } catch {}
    // A full load, so nothing of an earlier visit (its socket) carries on.
    const t = setTimeout(() => window.location.replace(to), 500);
    return () => clearTimeout(t);
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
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
        {house}
      </div>
      <div
        style={{
          fontFamily: "Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif",
          fontSize: 28,
        }}
      >
        {name ? (
          <>
            Welcome, <span style={{ color: "#D9B878" }}>{name}</span>
          </>
        ) : (
          "One moment"
        )}
      </div>
      <div style={{ fontSize: 13, color: "rgba(163,180,202,.8)" }}>Taking you in…</div>
    </main>
  );
}
