"use client";
// A Reply All floor's booking page (components/office/FloorBook.tsx). Public:
// a visitor books without an account (components/RequireAuth.tsx).
import { Suspense } from "react";
import { useParams } from "next/navigation";
import FloorBook from "@/components/office/FloorBook";

export default function FloorBookPage() {
  const params = useParams();
  const id = decodeURIComponent(String((params as any)?.id || ""));
  return (
    <Suspense fallback={null}>
      <FloorBook lobbyId={id} />
    </Suspense>
  );
}
