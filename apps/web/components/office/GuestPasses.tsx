"use client";

// A floor's guest passes: on Reply All a guest comes in on one of these, and
// everyone else signs in. The floor's owner makes a link for one person or one
// meeting, with an end; anyone opening it types a name and is in as a guest of
// this floor until it ends, two hours at least (api routes/guestJoin.ts
// /auth/guest-lobby). Revoke
// ends it. A booking or an RSVP from someone without an account makes its own
// pass (routes/floorCalendar.ts); they're listed here too.

import Portal from "./Portal";
import React, { useCallback, useEffect, useState } from "react";
import { onVeil } from "@/lib/a11y";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const ORIGIN = "https://replyall.group";

type Invite = {
  token: string;
  type: string;
  targetId: string | null;
  note: string | null;
  maxUses: number;
  uses: number;
  expiresAt: string | null;
  createdAt: string;
};

const ENDS: Array<[number, string]> = [
  [2, "2 hours"],
  [12, "Today (12 hours)"],
  [72, "3 days"],
  [168, "A week"],
  [720, "30 days"],
];

async function call(path: string, init?: RequestInit) {
  const r = await fetch(`${API}${path}`, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  return r.json().catch(() => ({}));
}

const linkOf = (token: string) => `${ORIGIN}/invite/${token}`;
const until = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export default function GuestPasses({
  lobbyId,
  floorName,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  onClose: () => void;
}) {
  const [list, setList] = useState<Invite[] | null>(null);
  const [who, setWho] = useState("");
  const [kind, setKind] = useState<"person" | "meeting">("person");
  const [hours, setHours] = useState(72);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [made, setMade] = useState("");
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    const j = await call("/invites/mine");
    const now = Date.now();
    setList(
      Array.isArray(j?.invites)
        ? j.invites.filter(
            (i: Invite) =>
              i.type === "GUEST" &&
              i.targetId === lobbyId &&
              (!i.expiresAt || Date.parse(i.expiresAt) > now) &&
              (i.maxUses === 0 || i.uses < i.maxUses),
          )
        : [],
    );
  }, [lobbyId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const make = async () => {
    if (!who.trim()) return setErr(kind === "person" ? "Who is it for?" : "What's the meeting?");
    setBusy(true);
    setErr("");
    const j = await call("/invites", {
      method: "POST",
      body: JSON.stringify({
        type: "GUEST",
        targetId: lobbyId,
        note: `${kind === "person" ? "For" : "Meeting"}: ${who.trim()}`,
        // One person may come back another day or on another device (the same
        // browser takes no new use while they're in); a meeting takes everyone.
        maxUses: kind === "person" ? (hours > 72 ? 30 : 10) : 0,
        ttlHours: hours,
      }),
    });
    setBusy(false);
    if (!j?.ok) return setErr(j?.message || "Couldn't make the link.");
    setMade(j.invite.token);
    setWho("");
    void load();
  };
  const copy = (token: string) =>
    void navigator.clipboard?.writeText(linkOf(token)).then(() => {
      setCopied(token);
      setTimeout(() => setCopied(""), 1600);
    });
  const revoke = async (token: string) => {
    if (!window.confirm("Revoke this link? Anyone who hasn't used it yet can't come in with it."))
      return;
    await call(`/invites/${encodeURIComponent(token)}`, { method: "DELETE" });
    if (made === token) setMade("");
    void load();
  };

  return (
    <Portal>
      <div className="ofc-gp-veil" role="presentation" onClick={onVeil(onClose)}>
        <style>{CSS}</style>
        <div className="ofc-gp" role="dialog" aria-modal="true" aria-label="Guest passes">
          <button className="ofc-gp-x" aria-label="Close" onClick={onClose}>
            ×
          </button>
          <div className="ofc-gp-kicker">{floorName}</div>
          <h2>Guest passes</h2>
          <p className="ofc-gp-p">
            Reply All is members only. Someone without an account comes in with a link from you:
            they type their name and they&apos;re on this floor until the link ends. Members just
            sign in.
          </p>

          <div className="ofc-gp-kinds">
            <button className={kind === "person" ? "is-on" : ""} onClick={() => setKind("person")}>
              For one person
            </button>
            <button
              className={kind === "meeting" ? "is-on" : ""}
              onClick={() => setKind("meeting")}
            >
              For one meeting
            </button>
          </div>
          <div className="ofc-gp-row">
            <input
              className="ofc-gp-in"
              value={who}
              maxLength={120}
              placeholder={
                kind === "person"
                  ? "Who it's for: Pat Lee, Acme Ltd"
                  : "The meeting: Q1 renewal review"
              }
              onChange={(e) => setWho(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void make()}
            />
            <select
              className="ofc-gp-in"
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
            >
              {ENDS.map(([h, l]) => (
                <option key={h} value={h}>
                  Ends in {l.toLowerCase()}
                </option>
              ))}
            </select>
            <button className="ofc-gp-main" disabled={busy} onClick={() => void make()}>
              {busy ? "Making…" : "Make the link"}
            </button>
          </div>
          {err && <div className="ofc-gp-err">{err}</div>}
          {made && (
            <div className="ofc-gp-made">
              <input readOnly value={linkOf(made)} onFocus={(e) => e.target.select()} />
              <button onClick={() => copy(made)}>{copied === made ? "Copied" : "Copy"}</button>
            </div>
          )}

          <div className="ofc-gp-h">Links that work now</div>
          {list === null ? (
            <p className="ofc-gp-p">Reading…</p>
          ) : list.length === 0 ? (
            <p className="ofc-gp-p">None. Make one above.</p>
          ) : (
            <ul className="ofc-gp-list">
              {list.map((i) => (
                <li key={i.token}>
                  <div>
                    <b>
                      {(i.note || "Guest link")
                        .replace(/^booking .*/, "A booking")
                        .replace(/^rsvp .*/, "An event RSVP")}
                    </b>
                    <span>
                      {i.expiresAt ? `until ${until(i.expiresAt)}` : "no end"}
                      {i.maxUses > 0
                        ? ` · used ${i.uses} of ${i.maxUses}`
                        : i.uses
                          ? ` · used ${i.uses}`
                          : ""}
                    </span>
                  </div>
                  <button onClick={() => copy(i.token)}>
                    {copied === i.token ? "Copied" : "Copy"}
                  </button>
                  <button onClick={() => void revoke(i.token)}>Revoke</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
.ofc-gp-veil{position:fixed;inset:0;z-index:9100;background:rgba(4,12,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:60px 14px 16px}
.ofc-gp{position:relative;width:min(640px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:20px 20px 18px;border-radius:14px;color:#EEF3F9;
  background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.3);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.ofc-gp h2{margin:2px 0 8px;font-size:22px}
.ofc-gp-x{position:absolute;top:10px;right:12px;background:none;border:none;color:rgba(170,186,206,.9);font-size:20px;cursor:pointer}
.ofc-gp-kicker{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#F6C36A;font-weight:700}
.ofc-gp-p{margin:0 0 12px;font-size:13.5px;line-height:1.5;color:rgba(214,226,240,.88)}
.ofc-gp-kinds{display:flex;gap:6px;margin-bottom:8px}
.ofc-gp-kinds button,.ofc-gp-list button,.ofc-gp-made button{appearance:none;cursor:pointer;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#EEF3F9;border-radius:8px;padding:6px 12px;font:inherit;font-size:13px;font-weight:700}
.ofc-gp-kinds button.is-on{border-color:#EF9F27;background:rgba(239,159,39,.18)}
.ofc-gp-row{display:flex;gap:6px;flex-wrap:wrap}
.ofc-gp-in{flex:1;min-width:160px;appearance:none;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.16);color:#EEF3F9;border-radius:8px;padding:8px 10px;font:inherit;font-size:13.5px}
select.ofc-gp-in{appearance:auto;color-scheme:dark;flex:0 1 auto}
.ofc-gp-main{appearance:none;cursor:pointer;border:1px solid #EF9F27;background:#EF9F27;color:#14121F;border-radius:8px;padding:8px 14px;font:inherit;font-size:13.5px;font-weight:800}
.ofc-gp-main:disabled{opacity:.6}
.ofc-gp-err{margin-top:6px;font-size:12.5px;color:#F2A49C}
.ofc-gp-made{display:flex;gap:6px;margin-top:10px}
.ofc-gp-made input{flex:1;appearance:none;background:rgba(239,159,39,.08);border:1px solid rgba(239,159,39,.5);color:#fff;border-radius:8px;padding:8px 10px;font:inherit;font-size:13px}
.ofc-gp-h{margin:16px 0 6px;font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(170,186,206,.9)}
.ofc-gp-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.ofc-gp-list li{display:flex;align-items:center;gap:6px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.04)}
.ofc-gp-list li > div{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;font-size:13px}
.ofc-gp-list li span{font-size:12px;color:rgba(170,186,206,.85)}
`;
