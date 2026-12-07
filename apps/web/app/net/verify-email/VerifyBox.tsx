"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export default function VerifyBox() {
  const sp = useSearchParams();
  const [state, setState] = useState<"busy" | "done" | "bad">("busy");
  const [signedIn, setSignedIn] = useState(false);
  const [why, setWhy] = useState("");

  useEffect(() => {
    const token = sp?.get("token") || "";
    if (!token) {
      setWhy("This link has no code in it.");
      setState("bad");
      return;
    }
    fetch(`${API}/auth/verify-email`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}) as any);
        if (!r.ok) {
          setWhy(
            String(j?.error) === "Token expired"
              ? "This link has expired."
              : "This link has already been used or isn't valid.",
          );
          setState("bad");
          return;
        }
        setSignedIn(!!j.signedIn);
        setState("done");
      })
      .catch(() => {
        setWhy("We couldn't reach Reply All. Check your connection and open the link again.");
        setState("bad");
      });
  }, [sp]);

  if (state === "busy")
    return (
      <>
        <p className="net-kicker">Your account</p>
        <h1>Confirming your email…</h1>
      </>
    );
  if (state === "done")
    return (
      <>
        <p className="net-kicker">Your account</p>
        <h1>Your email is confirmed.</h1>
        <p className="net-lead">Thanks. You&apos;re all set.</p>
        <a
          className="net-cta"
          href={signedIn ? "/lobby/commons" : "/login?next=%2Flobby%2Fcommons"}
        >
          {signedIn ? "Go in" : "Sign in"}
        </a>
      </>
    );
  return (
    <>
      <p className="net-kicker">Your account</p>
      <h1>That link didn&apos;t work.</h1>
      <p className="net-lead">{why}</p>
      <p>
        Sign in and you can ask for a fresh link, or <a href="/contact">write to us</a> and a person
        will sort it out.
      </p>
      <a className="net-cta" href="/login?next=%2Flobby%2Fcommons">
        Sign in
      </a>
    </>
  );
}
