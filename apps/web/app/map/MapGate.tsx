"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { hasAccount } from "../../lib/hasAccount";
import { usePhoneScreen } from "../../lib/phoneScreen";
import MapContent from "./MapContent";

// The Locator is off on phones (James 2026-12-17). The map itself never mounts
// there, so nothing is fetched for it. This page is the only place a person can
// stop sharing their location, so someone who shares keeps that button.

const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

export default function MapGate() {
  const phone = usePhoneScreen();
  if (phone === null) return <div className="weered-map-off" />;
  return phone ? <MapOffOnPhones /> : <MapContent />;
}

export function MapOffOnPhones() {
  const [sharing, setSharing] = useState<"no" | "yes" | "stopping" | "stopped" | "failed">("no");

  useEffect(() => {
    if (!hasAccount()) return;
    fetch(`${API}/me/location`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.optIn) setSharing("yes");
      })
      .catch(() => {});
  }, []);

  const stop = async () => {
    setSharing("stopping");
    try {
      const r = await fetch(`${API}/me/location`, { method: "DELETE" });
      setSharing(r.ok ? "stopped" : "failed");
    } catch {
      setSharing("failed");
    }
  };

  return (
    <div className="weered-map-off">
      <h1>The Locator isn&apos;t available on phones</h1>
      {sharing === "stopped" ? (
        <p role="status">You&apos;ve stopped sharing your location.</p>
      ) : sharing !== "no" ? (
        <>
          <p role="status">
            {sharing === "failed"
              ? "That didn't go through, so your location is still shared. Try again."
              : "You're sharing your approximate location."}
          </p>
          <button type="button" onClick={stop} disabled={sharing === "stopping"}>
            {sharing === "stopping" ? "Stopping..." : "Stop sharing"}
          </button>
        </>
      ) : null}
      <Link href="/home">Back to Home</Link>
    </div>
  );
}
