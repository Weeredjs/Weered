"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import EmptyState from "./EmptyState";
import LoadingState from "./LoadingState";
import EventDescribe from "./build/EventDescribe";
import { eventsSince } from "../lib/eventsSince";
import { isProHost } from "../lib/officeFloors";
import EventRsvp, { useRsvps } from "./office/EventRsvp";

const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

function authHeaders(): Record<string, string> {
  try {
    const t = localStorage.getItem("weered_token") || "";
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

async function apiFetch(path: string, opts?: RequestInit) {
  const r = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      ...(typeof opts?.body === "string" ? { "Content-Type": "application/json" } : {}),
      ...authHeaders(),
      ...(opts?.headers || {}),
    },
  });
  return r.json();
}

type EventItem = {
  id: string;
  title: string;
  description: string;
  category: string;
  startsAt: string;
  endsAt: string | null;
  status: string;
  promotionStatus: string;
};

export default function LobbyEvents({
  lobbyId,
  accent,
  canPost = false,
}: {
  lobbyId: string;
  accent?: string;
  canPost?: boolean;
}) {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [fTitle, setFTitle] = useState("");
  const [fDay, setFDay] = useState(0); // days from today
  const [fTime, setFTime] = useState(19 * 60); // minutes into the day
  const [fDesc, setFDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Reply All: I'm going, the invite and reminders, add to calendar (2026-12-05).
  const pro = typeof window !== "undefined" && isProHost();
  const rsvps = useRsvps(pro ? lobbyId : "");

  const load = useCallback(async () => {
    const j = await apiFetch(
      `/lobbies/${encodeURIComponent(lobbyId)}/events?from=${encodeURIComponent(eventsSince())}`,
    ).catch(() => null);
    if (j?.ok) setEvents(j.events.filter((e: EventItem) => e.status === "PUBLISHED"));
    setFailed(!j?.ok);
    setLoading(false);
  }, [lobbyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!fTitle.trim()) return;
    setBusy(true);
    setErr("");
    try {
      const when = new Date();
      when.setDate(when.getDate() + fDay);
      when.setHours(Math.floor(fTime / 60), fTime % 60, 0, 0);
      const j = await apiFetch(`/lobbies/${encodeURIComponent(lobbyId)}/events`, {
        method: "POST",
        body: JSON.stringify({
          title: fTitle.trim(),
          description: fDesc.trim(),
          startsAt: when.toISOString(),
          status: "PUBLISHED",
        }),
      });
      if (j?.ok) {
        setFormOpen(false);
        setFTitle("");
        setFDesc("");
        await load();
      } else {
        setErr(
          j?.error === "forbidden"
            ? `${pro ? "Floor" : "Community"} admins only.`
            : "Couldn't post the event.",
        );
      }
    } catch {
      setErr("Couldn't post the event.");
    }
    setBusy(false);
  };

  if (loading) return <LoadingState label="Loading events" />;

  const color = accent || "#7C3AED";
  const inputStyle: CSSProperties = {
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid rgba(255,255,255,.14)",
    background: "rgba(0,0,0,.25)",
    color: "rgba(236,242,250,.95)",
    fontSize: 13,
  };

  // One block across the top of the event cards (styles/58-lobby-cards.css).
  const postBar = canPost && (
    <div className="weered-flow-full" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <EventDescribe lobbyId={lobbyId} accent={color} onCreated={() => void load()} />
      <div
        style={{
          border: "1px solid rgba(255,255,255,.08)",
          borderRadius: 10,
          padding: formOpen ? "12px 14px" : "8px 14px",
          background: "rgba(255,255,255,.02)",
        }}
      >
        {formOpen ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <input
              style={inputStyle}
              placeholder={`Event title: ${pro ? "Plan review for new clients" : "Seed night on The Outpost"}`}
              value={fTitle}
              maxLength={120}
              onChange={(e) => setFTitle(e.target.value)}
            />
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {Array.from({ length: 7 }, (_, i) => {
                const d = new Date();
                d.setDate(d.getDate() + i);
                const label =
                  i === 0
                    ? "Tonight"
                    : i === 1
                      ? "Tomorrow"
                      : d.toLocaleDateString([], { weekday: "short", day: "numeric" });
                const sel = fDay === i;
                return (
                  <button
                    key={i}
                    onClick={() => setFDay(i)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      border: `1px solid ${sel ? color : "rgba(255,255,255,.16)"}`,
                      background: sel ? `${color}22` : "transparent",
                      color: sel ? color : "rgba(226,232,240,.8)",
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
              <select
                value={fTime}
                onChange={(e) => setFTime(Number(e.target.value))}
                style={{ ...inputStyle, padding: "6px 10px" }}
              >
                {Array.from({ length: 48 }, (_, i) => {
                  const mins = i * 30;
                  const d = new Date();
                  d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
                  return (
                    <option key={mins} value={mins}>
                      {d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    </option>
                  );
                })}
              </select>
            </div>
            <input
              style={inputStyle}
              placeholder="Details (optional)"
              value={fDesc}
              maxLength={300}
              onChange={(e) => setFDesc(e.target.value)}
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={create}
                disabled={busy || !fTitle.trim()}
                style={{
                  padding: "7px 16px",
                  borderRadius: 6,
                  border: `1px solid ${color}66`,
                  background: `${color}22`,
                  color: color,
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: "pointer",
                  opacity: busy || !fTitle.trim() ? 0.55 : 1,
                }}
              >
                {busy ? "Posting…" : "Post event"}
              </button>
              <button
                onClick={() => setFormOpen(false)}
                style={{
                  padding: "7px 12px",
                  borderRadius: 6,
                  border: "1px solid rgba(255,255,255,.14)",
                  background: "transparent",
                  color: "rgba(226,232,240,.8)",
                  fontSize: 12.5,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </div>
            {err && <div style={{ fontSize: 12, color: "#E08A83" }}>{err}</div>}
          </div>
        ) : (
          <button
            onClick={() => setFormOpen(true)}
            style={{
              background: "transparent",
              border: "none",
              color: color,
              fontWeight: 700,
              fontSize: 12.5,
              cursor: "pointer",
              padding: 0,
            }}
          >
            + Post an event
          </button>
        )}
      </div>
    </div>
  );

  if (events.length === 0)
    return (
      <div
        style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10, flex: 1 }}
      >
        {postBar}
        <EmptyState
          title={failed ? "Couldn't load the events." : "Nothing on the calendar."}
          hint={
            failed
              ? "Check your connection, then open this page again."
              : canPost
                ? `Post the first one: ${pro ? "a lunch and learn, a webinar, a client call." : "a seed night, a fight night, an org op."}`
                : "When events drop they'll show up here."
          }
        />
      </div>
    );

  return (
    <div
      className="weered-flow"
      style={{
        padding: "12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        overflowY: "auto",
        flex: 1,
        alignContent: "start",
      }}
    >
      {postBar}
      {events.map((ev) => {
        const start = new Date(ev.startsAt);
        const month = start.toLocaleString("en-US", { month: "short" }).toUpperCase();
        const day = start.getDate();
        const time = start.toLocaleString("en-US", { hour: "numeric", minute: "2-digit" });
        const isFeatured = ev.promotionStatus === "APPROVED";
        return (
          <div
            key={ev.id}
            style={{
              display: "flex",
              gap: 14,
              padding: "14px 16px",
              borderRadius: 10,
              border: `1px solid ${isFeatured ? color + "44" : "rgba(255,255,255,.08)"}`,
              background: isFeatured ? color + "0A" : "rgba(255,255,255,.03)",
            }}
          >
            <div style={{ width: 48, flexShrink: 0, textAlign: "center", paddingTop: 2 }}>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: ".6px",
                  color: color,
                  opacity: 0.8,
                }}
              >
                {month}
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1 }}>{day}</div>
              <div style={{ fontSize: 10, opacity: 0.5, marginTop: 2 }}>{time}</div>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{ev.title}</div>
                {isFeatured && (
                  <span
                    style={{
                      fontSize: 9,
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: `${color}22`,
                      border: `1px solid ${color}44`,
                      color: color,
                      fontWeight: 700,
                      letterSpacing: ".3px",
                    }}
                  >
                    FEATURED
                  </span>
                )}
                {ev.category && <span style={{ fontSize: 10, opacity: 0.4 }}>{ev.category}</span>}
              </div>
              {ev.description && (
                <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4, lineHeight: 1.4 }}>
                  {ev.description}
                </div>
              )}
              {pro && (
                <EventRsvp
                  eventId={ev.id}
                  lobbyId={lobbyId}
                  canInvite={canPost}
                  state={rsvps}
                  accent={color}
                />
              )}
              {ev.endsAt && (
                <div style={{ fontSize: 10, opacity: 0.4, marginTop: 4 }}>
                  Ends{" "}
                  {new Date(ev.endsAt).toLocaleString("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
