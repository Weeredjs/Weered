"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export default function ResetBox() {
  const sp = useSearchParams();
  const token = sp?.get("token") || "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(
    token ? "" : "This link has no code in it. Ask for a new one from the sign-in page.",
  );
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
      const j = await r.json().catch(() => ({}) as any);
      if (!r.ok)
        throw new Error(
          /expired|invalid/i.test(String(j?.error))
            ? "This link has expired or was already used. Ask for a new one from the sign-in page."
            : String(j?.error || "That didn't work. Try again."),
        );
      setDone(true);
    } catch (x: any) {
      setErr(String(x?.message || "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <>
        <p className="net-lead">Your password is changed.</p>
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
      {err && <p className="net-err">{err}</p>}
      <button type="submit" disabled={!token || busy}>
        {busy ? "Saving…" : "Save my new password"}
      </button>
    </form>
  );
}
