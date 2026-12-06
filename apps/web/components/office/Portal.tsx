"use client";

// Drawn on the page itself, not inside the floor. The floor's columns form a
// containing block for fixed elements (a transform or filter up the tree), so
// a fixed overlay drawn inside them lands offset and clipped (James 2026-12-06:
// the setup tour's light and prompt sat off the Design button, cut off at the
// right edge).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export default function Portal({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}
