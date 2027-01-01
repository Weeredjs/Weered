"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { OFFLINE, whyNot } from "@/lib/signInWords";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export default function ResetBox() {
  const sp = useSearchParams();
  const token = sp?.get("token") || "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(token ? "" : whyNot(400, { error: "Missing token" }));
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (pw.length < 6) return setErr("Use at least 6 characters.");
    if (pw !== pw2) return setErr("The two passwords don't match.");
    setBusy(true);
    try {
      const r = await fetch(`${API}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: pw }),
      });
      if (!r.ok) return setErr(whyNot(r.status, await r.json().catch(() => null), true));
      setDone(true);
    } catch {
      setErr(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <>
        <p className="net-lead" role="status">
          Your password is changed. Sign in with your email address and the new one.
        </p>
        <a className="net-cta" href="/login?next=%2Flobby%2Fcommons">
          Sign in
        </a>
      </>
    );
  return (
    <form className="net-form" onSubmit={submit}>
      <label htmlFor="pw">New password</label>
      <input
        id="pw"
        type="password"
        autoComplete="new-password"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        disabled={!token || busy}
      />
      <label htmlFor="pw2">The same again</label>
      <input
        id="pw2"
        type="password"
        autoComplete="new-password"
        value={pw2}
        onChange={(e) => setPw2(e.target.value)}
        disabled={!token || busy}
      />
      {err && (
        <p className="net-err" role="alert">
          {err}
        </p>
      )}
      <p className="net-note">
        <a href="/forgot-password">Get a new link</a>
      </p>
      <button type="submit" disabled={!token || busy}>
        {busy ? "Saving…" : "Save my new password"}
      </button>
    </form>
  );
}
