"use client";

// A Reply All floor event's actions: I'm going (an invite by email, then
// reminders the day before and as it starts), add it to my calendar, and for
// the floor's admins, invite the floor's members. The mail's "take me off the
// list" link lands on the floor's events with ?unrsvp=<key>, handled here once.
// API: routes/floorCalendar.ts.

import React, { useCallback, useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export type RsvpState = {
  counts: Record<string, number>;
  mine: string[];
  invited: Record<string, string>;
  mail: boolean;
  reload: () => void;
  notice: string;
};

/** Status 0 is no answer at all. */
async function call(path: string, init?: RequestInit): Promise<{ status: number; j: any }> {
  const r = await fetch(`${API}${path}`, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  }).catch(() => null);
  const j = await r?.json().catch(() => ({}));
  return { status: r?.status || 0, j: j || {} };
}

/** The floor's RSVPs: counts, mine, invited. Empty id = off. */
export function useRsvps(lobbyId: string): RsvpState {
  const [s, setS] = useState({
    counts: {} as Record<string, number>,
    mine: [] as string[],
    invited: {} as Record<string, string>,
    mail: false,
  });
  const [notice, setNotice] = useState("");
  const reload = useCallback(() => {
    if (!lobbyId) return;
    void call(`/lobbies/${encodeURIComponent(lobbyId)}/events/rsvps`).then(({ j }) => {
      if (j?.ok)
        setS({
          counts: j.counts || {},
          mine: j.mine || [],
          invited: j.invited || {},
          mail: !!j.mail,
        });
    });
  }, [lobbyId]);
  useEffect(() => {
    if (!lobbyId) return;
    const key = new URLSearchParams(window.location.search).get("unrsvp");
    if (key) {
      void call(`/events/rsvp/cancel`, { method: "POST", body: JSON.stringify({ key }) }).then(
        ({ status, j }) => {
          // A key that's used is someone already off it.
          const off = j?.ok || status === 404;
          setNotice(
            off
              ? "You're off the list. Thanks for letting them know."
              : "That didn't go through, so they still expect you. Open the link in your email again.",
          );
          if (off) {
            const u = new URL(window.location.href);
            u.searchParams.delete("unrsvp");
            window.history.replaceState(null, "", u.toString());
          }
          reload();
        },
      );
    } else reload();
  }, [lobbyId, reload]);
  return { ...s, reload, notice };
}

export default function EventRsvp({
  eventId,
  lobbyId,
  canInvite,
  state,
  accent,
}: {
  eventId: string;
  lobbyId: string;
  canInvite: boolean;
  state: RsvpState;
  accent: string;
}) {
  const going = state.mine.includes(eventId);
  const count = state.counts[eventId] || 0;
  const [ask, setAsk] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const rsvp = async (withAddress: boolean) => {
    setBusy(true);
    setMsg("");
    const { status, j } = await call(`/events/${encodeURIComponent(eventId)}/rsvp`, {
      method: "POST",
      body: JSON.stringify(withAddress ? { name, email } : {}),
    });
    setBusy(false);
    if (j?.ok) {
      setAsk(false);
      setMsg(
        state.mail ? "You're on the list. The invite is in your email." : "You're on the list.",
      );
      state.reload();
    } else if (j?.error === "name_required" || j?.error === "email_invalid") {
      if (withAddress)
        setMsg(j.error === "email_invalid" ? "That email doesn't look right." : "Add your name.");
      setAsk(true);
    } else
      setMsg(
        status === 429
          ? "Too many tries. Try again in a little while."
          : "Couldn't do that. Try again.",
      );
  };
  const unrsvp = async () => {
    setBusy(true);
    const { j } = await call(`/events/${encodeURIComponent(eventId)}/rsvp`, { method: "DELETE" });
    setBusy(false);
    setMsg(j?.ok ? "" : "That didn't go through, so they still expect you. Try again.");
    state.reload();
  };
  const invite = async () => {
    if (
      !window.confirm(
        "Email this event's invite to everyone on your floor? Each person gets it once.",
      )
    )
      return;
    setBusy(true);
    const { j } = await call(
      `/lobbies/${encodeURIComponent(lobbyId)}/events/${encodeURIComponent(eventId)}/invite`,
      {
        method: "POST",
      },
    );
    setBusy(false);
    if (j?.ok)
      setMsg(
        j.invited
          ? `Invited ${j.invited} ${j.invited === 1 ? "member" : "members"}.`
          : "Nobody else on the floor has an email to send to yet.",
      );
    else
      setMsg(
        j?.error === "already_invited"
          ? "The floor was already invited."
          : "Couldn't send the invites.",
      );
    state.reload();
  };

  const btn: React.CSSProperties = {
    appearance: "none",
    cursor: "pointer",
    padding: "5px 11px",
    borderRadius: 7,
    border: "1px solid rgba(255,255,255,.16)",
    background: "rgba(255,255,255,.05)",
    color: "rgba(236,242,250,.95)",
    fontSize: 12,
    fontWeight: 700,
    textDecoration: "none",
  };
  const main: React.CSSProperties = {
    ...btn,
    border: `1px solid color-mix(in srgb, ${accent} 60%, transparent)`,
    background: `color-mix(in srgb, ${accent} 22%, transparent)`,
  };
  const input: React.CSSProperties = {
    padding: "6px 9px",
    borderRadius: 6,
    border: "1px solid rgba(255,255,255,.16)",
    background: "rgba(0,0,0,.25)",
    color: "rgba(236,242,250,.95)",
    fontSize: 12.5,
    minWidth: 150,
  };

  return (
    <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
      {state.notice && <div style={{ fontSize: 12, color: "#9fe0b0" }}>{state.notice}</div>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {going ? (
          <button style={main} disabled={busy} onClick={unrsvp} title="Not going after all">
            ✓ Going
          </button>
        ) : (
          <button style={main} disabled={busy} onClick={() => void rsvp(false)}>
            I&apos;m going
          </button>
        )}
        <a style={btn} href={`${API}/events/${encodeURIComponent(eventId)}/ics`} download>
          Add to calendar
        </a>
        {canInvite && state.mail && !state.invited[eventId] && (
          <button style={btn} disabled={busy} onClick={invite}>
            Invite the floor
          </button>
        )}
        {count > 0 && <span style={{ fontSize: 11.5, opacity: 0.65 }}>{count} going</span>}
      </div>
      {ask && !going && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <input
            style={input}
            placeholder="Your name"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            style={input}
            type="email"
            placeholder="Email, for the invite"
            value={email}
            maxLength={200}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button style={main} disabled={busy} onClick={() => void rsvp(true)}>
            Send me the invite
          </button>
        </div>
      )}
      {msg && <div style={{ fontSize: 12, opacity: 0.8 }}>{msg}</div>}
    </div>
  );
}
