"use client";

// Design on a phone (or any window too narrow for the build panel beside the
// page): its Look tab alone, in a sheet over the bottom of the screen, with the
// page above it changing as you pick. Moving sections around still needs a
// computer. ShellDesigner.tsx decides which of the two opens.
import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { panel } from "../lobby-design/designerKit";

export default function PhoneDesign({
  accent,
  ink,
  title,
  dirty,
  saving,
  onSave,
  onCancel,
  children,
}: {
  accent: string;
  /** Words on the accent. */
  ink: string;
  title: string;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  /** Puts back how it was, and closes. */
  onCancel: () => void;
  children: React.ReactNode;
}) {
  // The wide designer's rules (styles/97-shell-design.css) slide the page over
  // to make room for its panel; nothing slides here.
  useEffect(() => {
    const d = document.documentElement;
    d.setAttribute("data-weered-shell-design", "phone");
    return () => {
      if (d.hasAttribute("data-weered-shell-design"))
        d.setAttribute("data-weered-shell-design", "1");
    };
  }, []);

  const btn: React.CSSProperties = {
    minHeight: 42,
    padding: "0 18px",
    borderRadius: 999,
    fontWeight: 800,
    fontSize: 14,
    fontFamily: "inherit",
    cursor: "pointer",
  };
  return createPortal(
    <div
      role="dialog"
      aria-label={title}
      className="weered-phone-design"
      style={{
        ...panel,
        left: 0,
        right: 0,
        bottom: 0,
        height: "min(62dvh, 560px)",
        borderRadius: "18px 18px 0 0",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "12px 14px",
          borderBottom: "1px solid rgba(255,255,255,.08)",
        }}
      >
        <b style={{ flex: 1, minWidth: 0, fontSize: 15 }}>
          <span style={{ color: accent }}>✦</span> {title}
        </b>
        <button
          type="button"
          onClick={onCancel}
          style={{
            ...btn,
            border: "1px solid rgba(255,255,255,.18)",
            background: "transparent",
            color: "inherit",
          }}
        >
          {dirty ? "Cancel" : "Close"}
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={saving || !dirty}
          style={{
            ...btn,
            border: "none",
            background: accent,
            color: ink,
            opacity: saving || !dirty ? 0.5 : 1,
          }}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          overscrollBehavior: "contain",
          padding: "2px 14px 12px",
        }}
      >
        {children}
        <p style={{ margin: "14px 0 8px", fontSize: 12, lineHeight: 1.45, opacity: 0.6 }}>
          To move sections or add blocks, open Design on a computer.
        </p>
      </div>
    </div>,
    document.body,
  );
}
