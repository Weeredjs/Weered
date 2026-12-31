"use client";

// Something opened over the page from one of its buttons: closed with the ×,
// Escape, or a press beside it. The keyboard goes into it and comes back to
// that button.

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { onVeil } from "@/lib/a11y";

export default function Sheet({
  label,
  look = "ofc-sheet",
  className = "",
  onClose,
  children,
}: {
  label: string;
  /** What its classes start with: Reply All's sheet, or another page's own. */
  look?: string;
  className?: string;
  /** Keep it the same function from one draw to the next. */
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(from)) box.current?.focus();
    return () => from?.focus?.();
  }, []);

  return createPortal(
    <div className={`${look}-back`} role="presentation" onClick={onVeil(onClose)}>
      <div
        ref={box}
        tabIndex={-1}
        className={`${look} ${className}`}
        style={{ position: "relative", outline: "none" }}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <button type="button" className={`${look}-close`} aria-label="Close" onClick={onClose}>
          ×
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}
