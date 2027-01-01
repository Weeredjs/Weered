"use client";

import { useState } from "react";
import { askForReset } from "@/lib/askForReset";

export default function ForgotBox() {
  const [who, setWho] = useState("");
  const [state, setState] = useState<"" | "busy" | "sent">("");
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setState("busy");
    const why = await askForReset(who);
    setErr(why);
    setState(why ? "" : "sent");
  }

  if (state === "sent")
    return (
      <div role="status">
        <p className="net-lead">If that address has an account, an email is on its way to it.</p>
        <p>
          It has a link to choose a new password, good for an hour. If you joined with LinkedIn or
          Google it says so instead. Nothing after a few minutes? Look in your spam folder.
        </p>
        <a className="net-cta" href="/login?next=%2Flobby%2Fcommons">
          Back to sign in
        </a>
      </div>
    );
  return (
    <form className="net-form" onSubmit={submit} noValidate>
      <label htmlFor="who">The email address you joined with</label>
      <input
        id="who"
        type="email"
        autoComplete="email"
        value={who}
        onChange={(e) => setWho(e.target.value)}
        maxLength={254}
        disabled={state === "busy"}
      />
      {err && (
        <p className="net-err" role="alert">
          {err}
        </p>
      )}
      <button type="submit" disabled={state === "busy"}>
        {state === "busy" ? "Sending…" : "Email me a link"}
      </button>
      <p className="net-note">
        <a href="/login?next=%2Flobby%2Fcommons">Back to sign in</a>
      </p>
    </form>
  );
}
