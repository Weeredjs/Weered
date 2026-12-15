"use client";

// Renewal math on its own page. Drawn in the browser alone: its figures are
// worked out as it draws, and the server's copy came out a hair different.
import dynamic from "next/dynamic";

const RenewalTools = dynamic(() => import("@/components/office/RenewalTools"), {
  ssr: false,
  loading: () => <p className="net-note">Opening…</p>,
});

export default function RenewalRoom() {
  return (
    <div style={{ maxWidth: 620, minHeight: 560 }}>
      <RenewalTools />
    </div>
  );
}
