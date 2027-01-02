"use client";
// Where the box to write in would be, for someone who can only read: signed
// out, or here on a guest pass. Signing in brings them back to this page.
import React from "react";
import Link from "next/link";

export default function JoinIn({
  guest,
  children,
}: {
  guest: boolean;
  /** What comes after "Sign in". */
  children: React.ReactNode;
}) {
  // A guest's own way to an account is in the bar at the top (UniversalBar):
  // the sign-in page would only send them back here.
  if (guest) return <>You&apos;re here as a guest. It takes an account to join in.</>;
  const { pathname, search } = window.location;
  return (
    <>
      <Link
        href={`/login?next=${encodeURIComponent(pathname + search)}`}
        style={{ textDecoration: "underline" }}
      >
        Sign in
      </Link>{" "}
      {children}
    </>
  );
}
