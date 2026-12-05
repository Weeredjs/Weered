"use client";

// A member's favourite spots (api routes/myOffice.ts): up to three rooms they
// picked, on their card for anyone to go to. Only on Reply All's hosts.
import Link from "next/link";
import { useEffect, useState } from "react";
import { isProHost } from "@/lib/officeFloors";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
type Spot = { roomId: string; name: string; here?: number };

export async function loadSpots(userId: string): Promise<Spot[]> {
  try {
    const r = await fetch(`${API}/office/spots?userId=${encodeURIComponent(userId)}`, {
      cache: "no-store",
    });
    const j = await r.json();
    return Array.isArray(j?.spots) ? j.spots : [];
  } catch {
    return [];
  }
}

export async function saveMySpots(roomIds: string[]): Promise<Spot[] | null> {
  try {
    const r = await fetch(`${API}/office/spots`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomIds }),
    });
    const j = await r.json();
    return r.ok && Array.isArray(j?.spots) ? j.spots : null;
  } catch {
    return null;
  }
}

export default function FavouriteSpots({ userId }: { userId: string }) {
  const [spots, setSpots] = useState<Spot[]>([]);
  useEffect(() => {
    if (!isProHost() || !userId) return;
    let off = false;
    void loadSpots(userId).then((s) => !off && setSpots(s));
    return () => {
      off = true;
    };
  }, [userId]);
  if (!spots.length) return null;
  return (
    <div className="ofc-spots" aria-label="Favourite spots">
      <div className="ofc-spots-h">Favourite spots</div>
      <div className="ofc-spots-row">
        {spots.map((s) => (
          <Link key={s.roomId} href={`/room/${s.roomId}`} className="ofc-spot">
            ◇ {s.name}
            {s.here ? <small> · {s.here} here</small> : null}
          </Link>
        ))}
      </div>
    </div>
  );
}
