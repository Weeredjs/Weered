"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import FreshLink from "@/components/auth/FreshLink";
import { OFFLINE, whyNot } from "@/lib/signInWords";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export default function VerifyBox() {
  const sp = useSearchParams();
  const [state, setState] = useState<"busy" | "done" | "held" | "bad">("busy");
  const [signedIn, setSignedIn] = useState(false);
  const [why, setWhy] = useState("");
  // The firm's floor a confirmed work address just joined (api auth.ts).
  const [floor, setFloor] = useState("");

  useEffect(() => {
    const token = sp?.get("token") || "";
    if (!token) {
      setWhy(whyNot(400, { error: "Missing token" }));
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
          setWhy(whyNot(r.status, j, true));
          setState(j?.error === "banned" ? "held" : "bad");
          return;
        }
        setSignedIn(!!j.signedIn);
        if (typeof j.floor === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(j.floor)) setFloor(j.floor);
        setState("done");
      })
      .catch(() => {
        setWhy(OFFLINE);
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
  if (state === "done") {
    const to = floor ? `/lobby/${floor}` : "/lobby/commons";
    return (
      <>
        <p className="net-kicker">Your account</p>
        <h1>Your email is confirmed.</h1>
        <p className="net-lead">
          {floor ? "Thanks. You're on your firm's floor." : "Thanks. You're all set."}
        </p>
        <a className="net-cta" href={signedIn ? to : `/login?next=${encodeURIComponent(to)}`}>
          {signedIn ? (floor ? "Go to your floor" : "Go in") : "Sign in"}
        </a>
      </>
    );
  }
  if (state === "held")
    return (
      <>
        <p className="net-kicker">Your account</p>
        <h1>Your email is confirmed.</h1>
        <p className="net-lead">{why}</p>
      </>
    );
  return (
    <>
      <p className="net-kicker">Your account</p>
      <h1>That link didn&apos;t work.</h1>
      <p className="net-lead">{why}</p>
      <p>
        If it keeps happening, <a href="/contact">write to us</a> and a person will sort it out.
      </p>
      <FreshLink buttonClass="net-cta" />
      <p>
        <a href="/login?next=%2Flobby%2Fcommons">Sign in</a>
      </p>
    </>
  );
}
