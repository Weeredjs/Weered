"use client";

// A floor that closed when its payment ended, offered back to its owner at the
// top of /firm (api routes/officeFloorBuy.ts reopen). Everything on it is as
// they left it; before this a lapsed floor could never come back.
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export default function ReopenFloor() {
  const [floors, setFloors] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    let off = false;
    fetch(`${API}/office/floors/closed`, { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => !off && Array.isArray(j?.floors) && setFloors(j.floors))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);

  const reopen = async (id: string, plan: "month" | "year") => {
    if (busy) return;
    setBusy(id);
    setNote("");
    const j = await fetch(`${API}/office/floors/${encodeURIComponent(id)}/reopen`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan }),
    })
      .then((r) => r.json())
      .catch(() => null);
    if (j?.opened) return window.location.assign(`/lobby/${encodeURIComponent(j.opened)}?opened=1`);
    if (j?.url) return window.location.assign(j.url);
    setBusy("");
    setNote(j?.message || "That didn't work. Try again in a minute.");
  };

  if (!floors.length) return null;
  return (
    <section className="net-form" aria-label="Your closed floor">
      {floors.map((f) => (
        <div key={f.id}>
          <p>
            <strong>{f.name}</strong> closed when its payment ended. Its rooms and people are as you
            left them.
          </p>
          <button type="button" disabled={!!busy} onClick={() => void reopen(f.id, "month")}>
            Reopen for $100 a month
          </button>{" "}
          <button type="button" disabled={!!busy} onClick={() => void reopen(f.id, "year")}>
            Reopen for $1,000 a year
          </button>
        </div>
      ))}
      {note && (
        <p className="net-note" role="alert">
          {note}
        </p>
      )}
    </section>
  );
}
