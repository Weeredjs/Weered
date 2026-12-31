"use client";
import React from "react";
import { META } from "./ForumHelpers";

/** A read that never came back. It loaded for ever, or called the board empty. */
export default function CouldntLoad({ what, again }: { what: string; again: () => unknown }) {
  return (
    <div role="status" style={{ textAlign: "center", padding: "48px 20px", fontSize: 14 }}>
      <div style={{ color: "rgba(243,244,246,.75)", fontWeight: 700 }}>
        Couldn&apos;t load {what}. Check your connection.
      </div>
      <button
        type="button"
        className="weered-btn"
        onClick={() => void again()}
        style={{ ...META, marginTop: 12, fontSize: 12, padding: "6px 12px" }}
      >
        Try again
      </button>
    </div>
  );
}
