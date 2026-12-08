"use client";

// One address for a member's own office (Fathom's "Your office" row, James
// 2026-12-08 on cross-linking the two): replyall.group/office. Signed in, it
// opens their office, making it on the Commons the first time, as the menu's
// "My office" does; signed out, the sign-in door sends them back here after
// (middleware.ts sends them there before this page draws).
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { loadMyOffice, openMyOffice } from "@/lib/myOffice";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export default function MyOfficeDoor() {
  const router = useRouter();
  const [note, setNote] = useState("Opening your office…");
  useEffect(() => {
    let off = false;
    (async () => {
      const signedIn = await fetch(`${API}/office/mine`, {
        credentials: "include",
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((j) => j?.signedIn !== false)
        .catch(() => true);
      if (off) return;
      if (!signedIn) return router.replace("/login?next=%2Foffice");
      try {
        const o = (await loadMyOffice()) || (await openMyOffice(""));
        if (!off) router.replace(`/room/${o.roomId}`);
      } catch {
        if (!off) setNote("Your office didn't open. Taking you to the Commons.");
        setTimeout(() => !off && router.replace("/lobby/commons"), 1500);
      }
    })();
    return () => {
      off = true;
    };
  }, [router]);
  return (
    <main style={{ minHeight: "60vh", display: "grid", placeItems: "center", opacity: 0.8 }}>
      <p role="status">{note}</p>
    </main>
  );
}
