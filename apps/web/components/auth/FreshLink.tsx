"use client";

import React, { useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

/**
 * A new "confirm your email" link, asked for where the old one failed. Signed
 * in, one press does it; signed out, they give the address or username they
 * joined with. The page used to say "sign in and you can ask for a fresh link",
 * and there was nowhere to ask (hardening 2026-12-22).
 */
export default function FreshLink({
  buttonClass,
  inputClass,
}: {
  buttonClass?: string;
  inputClass?: string;
}) {
  const [who, setWho] = useState("");
  const [state, setState] = useState<"ask" | "type" | "busy" | "sent" | "confirmed" | "failed">(
    "ask",
  );

  async function send(username: string) {
    setState("busy");
    try {
      const r = await fetch(`${API}/auth/resend-verification`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(username ? { username } : {}),
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) return setState("failed");
      if (j.confirmed) return setState("confirmed");
      setState(j.sent || username ? "sent" : "type");
    } catch {
      setState("failed");
    }
  }

  if (state === "confirmed") return <p role="status">Your email is already confirmed.</p>;
  if (state === "sent")
    return (
      <p role="status">
        If there&apos;s an account waiting on it, a fresh link is on its way. It works for 24 hours.
      </p>
    );
  if (state === "type")
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (who.trim()) void send(who.trim());
        }}
        style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
      >
        <input
          className={inputClass}
          value={who}
          onChange={(e) => setWho(e.target.value)}
          aria-label="The email address you joined with"
          placeholder="The email address you joined with"
          autoComplete="email"
          maxLength={254}
          style={{ flex: "1 1 220px", minWidth: 0, padding: "10px 12px", font: "inherit" }}
        />
        <button type="submit" className={buttonClass}>
          Send it
        </button>
      </form>
    );
  return (
    <>
      <button
        type="button"
        className={buttonClass}
        disabled={state === "busy"}
        onClick={() => void send("")}
      >
        {state === "busy" ? "Sending…" : "Send me a fresh link"}
      </button>
      {state === "failed" && (
        <p role="alert">That didn&apos;t go through. Wait a little and try again.</p>
      )}
    </>
  );
}
