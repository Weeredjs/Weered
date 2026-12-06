"use client";

// The office menu's Fathom row (api routes/fathomLink.ts). A member linked to
// Fathom gets "Your Fathom desk", opening Fathom under Fathom's own session; a
// member not yet linked gets "Link your Fathom desk" (subscribers only: Fathom
// says no to anyone else). Back from Fathom, the outcome shows here once.
import { useEffect, useState } from "react";
import FathomAsk from "./FathomAsk";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Me = { on?: boolean; linked?: boolean; deskUrl?: string; tenantName?: string };

const OUTCOME: Record<string, string> = {
  linked: "Linked to Fathom.",
  declined: "Not linked: you said no on Fathom's page.",
  not_subscriber: "Not linked: that Fathom login isn't on a subscription.",
  expired: "That took too long. Try linking again.",
  failed: "That didn't link. Try again.",
  off: "Linking to Fathom isn't on yet.",
};

const CLS =
  "weered-left-link rounded-xl border px-3 py-2.5 transition-all flex items-center gap-2.5 border-white/[.06] bg-white/[.02] hover:bg-white/[.06] hover:border-white/[.12]";

export default function FathomRow() {
  const [me, setMe] = useState<Me | null>(null);
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const outcome = q.get("fathom");
    if (outcome) {
      setNote(OUTCOME[outcome] || "");
      q.delete("fathom");
      const rest = q.toString();
      history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
    }
    let off = false;
    fetch(`${API}/fathom/me`, { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => !off && setMe(j))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);

  if (!me?.on) return null;
  const here =
    typeof window !== "undefined" ? window.location.pathname + window.location.search : "/";
  return (
    <div className="ofc-fathom-row" style={{ display: "contents" }}>
      {me.linked ? (
        <a
          className={CLS}
          href={me.deskUrl || "https://fathom.scotiablue.com/desk"}
          target="_blank"
          rel="noopener"
        >
          <img
            src="/brand/replyall/fathom.png"
            alt=""
            width={16}
            height={16}
            style={{ borderRadius: 4 }}
          />
          <span className="flex-1 font-semibold text-[13px]">Your Fathom desk</span>
          <span className="text-[11px] opacity-60">↗</span>
        </a>
      ) : (
        // No Fathom yet: the row stays, and opens a note to James or the link
        // (FathomAsk.tsx; James 2026-12-06).
        <button
          type="button"
          className={CLS}
          onClick={() => setAsk(true)}
          style={{ textAlign: "left" }}
        >
          <img
            src="/brand/replyall/fathom.png"
            alt=""
            width={16}
            height={16}
            style={{ borderRadius: 4, opacity: 0.8 }}
          />
          <span className="flex-1 font-semibold text-[13px]">Your Fathom desk</span>
        </button>
      )}
      {note && <div className="ofc-nav-hint">{note}</div>}
      {ask && <FathomAsk onClose={() => setAsk(false)} />}
    </div>
  );
}
