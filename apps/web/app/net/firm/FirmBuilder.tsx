"use client";

// Opening a firm's floor (api routes/officeFloorBuy.ts): a name, an address
// checked as it's typed, what kind of firm, monthly or yearly, and a founding
// code if they have one. A code opens the floor at once; otherwise Stripe's
// checkout, and back to the new floor once Stripe says it's paid.
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const KINDS = [
  { id: "brokerage", label: "Brokerage or advisory" },
  { id: "mga", label: "MGA" },
  { id: "carrier", label: "Insurer" },
  { id: "", label: "Something else" },
];

const slugOf = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export default function FirmBuilder() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [touched, setTouched] = useState(false);
  const [kind, setKind] = useState("brokerage");
  const [plan, setPlan] = useState<"month" | "year">("month");
  const [code, setCode] = useState("");
  // Its trade (api lib/industries.ts), and the floor whose "Get one" brought
  // them here (James 2026-12-06): kept through sign-in in this tab.
  const [industry, setIndustry] = useState("benefits");
  const [industries, setIndustries] = useState<{ id: string; label: string }[]>([]);
  const [ref, setRef] = useState("");
  const [check, setCheck] = useState<{ free: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem("weered_user") || "null");
      setSignedIn(!!(u && u.id && !u.isGuest));
    } catch {
      setSignedIn(false);
    }
    const q = new URLSearchParams(window.location.search);
    try {
      const r = q.get("ref") || sessionStorage.getItem("ra-firm-ref") || "";
      if (/^[a-z0-9-]{1,64}$/.test(r)) {
        setRef(r);
        sessionStorage.setItem("ra-firm-ref", r);
      }
      const i = q.get("industry");
      if (i && /^[a-z]{2,20}$/.test(i)) setIndustry(i);
    } catch {}
    fetch(`${API}/office/industries`)
      .then((r) => r.json())
      .then((j) => Array.isArray(j?.industries) && setIndustries(j.industries))
      .catch(() => {});
    if (q.get("cancelled")) setNote("Checkout cancelled. Nothing was charged.");
    if (q.get("error") === "payment")
      setNote(
        "We couldn't confirm the payment. If you were charged, your floor opens by itself within a few minutes. If it doesn't, write to us on the Contact page.",
      );
    if (q.get("error") === "opening")
      setNote("Your payment went through and your floor is being opened. Give it a few minutes.");
    if (q.get("error") === "address")
      setNote(
        "Your payment went through, but that address was taken while you were paying. We've been told and will write to you to sort it out.",
      );
  }, []);

  // The address follows the name until it's edited by hand.
  useEffect(() => {
    if (!touched) setId(slugOf(name));
  }, [name, touched]);

  useEffect(() => {
    if (!id) return setCheck(null);
    let off = false;
    const t = window.setTimeout(() => {
      fetch(`${API}/office/floors/address?id=${encodeURIComponent(id)}`)
        .then((r) => r.json())
        .then((j) => !off && setCheck({ free: !!j?.free, message: String(j?.message || "") }))
        .catch(() => {});
    }, 350);
    return () => {
      off = true;
      window.clearTimeout(t);
    };
  }, [id]);

  const open = async () => {
    if (busy) return;
    if (!name.trim()) return setNote("Name your floor.");
    if (!check?.free) return setNote(check?.message || "Pick an address that's free.");
    setBusy(true);
    setNote("");
    try {
      const r = await fetch(`${API}/office/floors/open`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          id,
          tier: industry === "benefits" ? kind : "",
          industry,
          ref: ref || undefined,
          plan,
          code: code.trim() || undefined,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (j?.opened)
        return window.location.assign(`/lobby/${encodeURIComponent(j.opened)}?opened=1`);
      if (j?.url) return window.location.assign(j.url);
      setNote(j?.message || "That didn't work. Try again in a minute.");
    } catch {
      setNote("That didn't work. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  };

  if (signedIn === false)
    return (
      <p className="net-note">
        Sign in first, then come back here.{" "}
        <a href="/login?lobby=commons&next=%2Ffirm">Sign in or make an account</a>
      </p>
    );

  return (
    <form
      className="net-form"
      onSubmit={(e) => {
        e.preventDefault();
        void open();
      }}
    >
      <label htmlFor="firm-name">Your firm&apos;s name</label>
      <input id="firm-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />

      <label htmlFor="firm-id">Its address</label>
      <input
        id="firm-id"
        value={id}
        maxLength={40}
        onChange={(e) => {
          setTouched(true);
          setId(slugOf(e.target.value));
        }}
      />
      <p className="net-note" aria-live="polite">
        {id ? (
          <>
            <strong>{id}.replyall.group</strong>{" "}
            {check ? (check.free ? "is free." : check.message) : "checking…"}
          </>
        ) : (
          "Letters, numbers and dashes."
        )}
      </p>

      <label htmlFor="firm-trade">What trade</label>
      <select id="firm-trade" value={industry} onChange={(e) => setIndustry(e.target.value)}>
        {(industries.length
          ? industries
          : [{ id: "benefits", label: "Group benefits and insurance" }]
        ).map((i) => (
          <option key={i.id} value={i.id}>
            {i.label}
          </option>
        ))}
      </select>
      <p className="net-note">
        {industry === "benefits"
          ? "Your floor reads the benefits and insurance press, and Fathom can come into its rooms."
          : "Your floor reads your trade's own press, and starts with a desk of its usual links, which you can change."}
      </p>

      {industry === "benefits" && (
        <>
          <label htmlFor="firm-kind">What kind of firm</label>
          <select id="firm-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </>
      )}

      <label htmlFor="firm-plan">How you&apos;d like to pay</label>
      <select
        id="firm-plan"
        value={plan}
        onChange={(e) => setPlan(e.target.value === "year" ? "year" : "month")}
      >
        <option value="month">$100 a month</option>
        <option value="year">$1,000 a year (two months free)</option>
      </select>

      <label htmlFor="firm-code">Founding firm code (if you have one)</label>
      <input
        id="firm-code"
        value={code}
        maxLength={40}
        onChange={(e) => setCode(e.target.value)}
        autoComplete="off"
      />

      {note && (
        <p className="net-err" role="alert">
          {note}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "One moment…" : code.trim() ? "Open my floor" : "Continue to payment"}
      </button>
      <p className="net-note">
        Once it&apos;s open, &quot;Make it yours&quot; on your floor sets your logo, colours and
        rooms.
      </p>
    </form>
  );
}
