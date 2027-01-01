"use client";

// A client who booked a time with this firm, just in on the link in their
// e-mail: who they're meeting, when, and where to wait. They used to land on
// the floor's list of rooms with a welcome and no word of their meeting
// (2027-01-01). What they booked comes with their way in (api
// lib/bookedGuest.ts) and is kept with the visit (lib/guestSession.ts).

import Link from "next/link";
import React, { useEffect, useState } from "react";
import type { GuestBooking } from "@/lib/guestSession";

/** How early counts as here: the host is told of anyone from then on. */
const EARLY_MS = 60 * 60_000;

export function bookedWords(b: GuestBooking, now: number): { line: string; go: boolean } {
  if (now < Date.parse(b.start) - EARLY_MS)
    return {
      line: `You're early. Come back a few minutes before ${b.at}: the link in your email still works.`,
      go: false,
    };
  const told = !b.told
    ? ""
    : b.byMail
      ? "We've emailed them that you're here. "
      : "They know you're here. ";
  return b.room
    ? { line: `${told}You meet in their office: knock, and they'll let you in.`, go: true }
    : {
        line: `${told}Stay on this page. The room they open shows up here, and you press it to join.`,
        go: false,
      };
}

export default function BookedHere({ booking }: { booking: GuestBooking }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const { line, go } = bookedWords(booking, now);
  return (
    <section
      aria-label="Your booking"
      style={{
        margin: "2px 0 10px",
        padding: "11px 13px",
        borderRadius: 10,
        border: "1px solid color-mix(in srgb, var(--o-d9b878) 45%, transparent)",
        background: "color-mix(in srgb, var(--o-d9b878) 9%, transparent)",
        fontSize: 13,
        lineHeight: 1.5,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 14 }}>You&apos;re booked with {booking.with}</div>
      <div style={{ color: "var(--o-d9b878)" }}>{booking.when}</div>
      <div style={{ marginTop: 4 }} role="status">
        {line}
      </div>
      {go && booking.room && (
        <Link
          href={`/room/${encodeURIComponent(booking.room)}`}
          className="ofc-btn is-main"
          style={{ display: "inline-block", marginTop: 9 }}
        >
          Go to their office
        </Link>
      )}
    </section>
  );
}
