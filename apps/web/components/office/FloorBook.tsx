"use client";

// A Reply All floor's booking page: /lobby/<id>/book, and
// <id>.replyall.group/book. A visitor picks a time in the floor's own zone
// (their own clock beside it), gives a name and an email, and the invite and
// reminders come from Reply All (api routes/floorCalendar.ts). The floor's
// owner and admins see their calendar above it: open or not, who people meet,
// hours, zone, what's booked, and the private link for Outlook or Google.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { hasAccount } from "@/lib/hasAccount";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Booking = {
  id: string;
  start: string;
  end: string;
  name: string;
  email: string;
  note?: string;
};
type Hours = Record<string, Array<[string, string]>>;
type Cal = {
  floor: { id: string; name: string; logoUrl: string | null; accent: string | null };
  open: boolean;
  hostName: string;
  slotMin: number;
  tz: string;
  zone: string;
  slots: string[];
  host: boolean;
  bookings?: Booking[];
  settings?: { hours: Hours; slotMin: number; leadHours: number; horizonDays: number; tz?: string };
  hostEmail?: string;
  feed?: string;
};

const ZONES: Array<[string, string]> = [
  ["America/St_Johns", "Newfoundland"],
  ["America/Halifax", "Atlantic"],
  ["America/Toronto", "Eastern"],
  ["America/Winnipeg", "Central"],
  ["America/Regina", "Saskatchewan"],
  ["America/Edmonton", "Alberta"],
  ["America/Vancouver", "Pacific"],
  ["America/Whitehorse", "Yukon"],
];
const DAYS: Array<[string, string]> = [
  ["1", "Mon"],
  ["2", "Tue"],
  ["3", "Wed"],
  ["4", "Thu"],
  ["5", "Fri"],
  ["6", "Sat"],
  ["0", "Sun"],
];
const HALF_HOURS = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, "0");
  return `${h}:${i % 2 ? "30" : "00"}`;
});
const ERRORS: Record<string, string> = {
  slot_taken: "Someone just took that time. Pick another.",
  name_required: "Add your name.",
  email_invalid: "That email doesn't look right.",
  already_booked: "You already have two times booked here.",
  calendar_full: "The calendar is full for today. Try again tomorrow.",
  closed: "This floor isn't taking bookings online right now.",
};

const fmt = (iso: string, tz: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, ...o }).format(new Date(iso));
const hhmm = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  const d = new Date(Date.UTC(2000, 0, 1, h, m));
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
};

/** Status 0 is no answer at all: no connection, or the site just restarting. */
async function call(path: string, init?: RequestInit): Promise<{ status: number; j: any }> {
  const r = await fetch(`${API}${path}`, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
  }).catch(() => null);
  const j = await r?.json().catch(() => ({}));
  return { status: r?.status || 0, j: j || {} };
}

export default function FloorBook({ lobbyId }: { lobbyId: string }) {
  const sp = useSearchParams();
  const cancelKey = sp?.get("cancel") || "";
  const [cal, setCal] = useState<Cal | null>(null);
  // Why there's nothing to show: there's no such calendar, or we couldn't ask.
  const [missing, setMissing] = useState<"" | "none" | "unsaid">("");

  const load = useCallback(async () => {
    const { status, j } = await call(`/floors/${encodeURIComponent(lobbyId)}/calendar`);
    if (j?.ok) setCal(j);
    setMissing(j?.ok ? "" : status === 404 ? "none" : "unsaid");
  }, [lobbyId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (missing && !cal)
    return (
      <Shell>
        {missing === "none" ? (
          <p className="fb-p">There&apos;s no calendar here.</p>
        ) : (
          <section className="fb-card">
            <p className="fb-p" role="alert">
              We couldn&apos;t open the calendar. Check your connection and try again.
            </p>
            <button className="fb-btn is-main" onClick={() => void load()}>
              Try again
            </button>
          </section>
        )}
      </Shell>
    );
  if (!cal)
    return (
      <Shell>
        <p className="fb-p">Opening the calendar…</p>
      </Shell>
    );

  const accent = /^#[0-9a-f]{6}$/i.test(cal.floor.accent || "") ? cal.floor.accent! : "#EF9F27";
  return (
    <Shell accent={accent}>
      <header className="fb-head">
        {cal.floor.logoUrl && /^https:\/\//.test(cal.floor.logoUrl) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cal.floor.logoUrl} alt="" className="fb-logo" />
        )}
        <div>
          <div className="fb-kicker">{cal.floor.name} · Reply All</div>
          <h1 className="fb-h1">Book time with {cal.hostName}</h1>
        </div>
      </header>
      {cancelKey ? (
        <CancelBooking cancelKey={cancelKey} lobbyId={lobbyId} />
      ) : (
        <>
          {cal.host && <HostPanel cal={cal} lobbyId={lobbyId} onSaved={setCal} reload={load} />}
          <BookForm cal={cal} lobbyId={lobbyId} onBooked={load} />
        </>
      )}
    </Shell>
  );
}

function Shell({ children, accent = "#EF9F27" }: { children: React.ReactNode; accent?: string }) {
  return (
    <div className="fb-page" style={{ ["--fb-a" as any]: accent }}>
      <style>{CSS}</style>
      <div className="fb-col">{children}</div>
    </div>
  );
}

function BookForm({ cal, lobbyId, onBooked }: { cal: Cal; lobbyId: string; onBooked: () => void }) {
  const tz = cal.tz;
  const [mine, setMine] = useState("");
  useEffect(() => {
    try {
      setMine(Intl.DateTimeFormat().resolvedOptions().timeZone || "");
    } catch {
      /* the floor's zone only */
    }
  }, []);
  const dayKey = useCallback(
    (iso: string) => fmt(iso, tz, { year: "numeric", month: "2-digit", day: "2-digit" }),
    [tz],
  );
  const days = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of cal.slots) if (!m.has(dayKey(s))) m.set(dayKey(s), s);
    return [...m.entries()].slice(0, 21);
  }, [cal.slots, dayKey]);
  const [day, setDay] = useState("");
  const [pick, setPick] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [trap, setTrap] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  // The floor is for members: a client without an account comes in on the link
  // in their email, and a button to the floor led them to a sign-in form.
  const [member, setMember] = useState(false);
  useEffect(() => setMember(hasAccount()), []);
  useEffect(() => {
    if (!day && days[0]) setDay(days[0][0]);
  }, [day, days]);

  const time = (iso: string) => fmt(iso, tz, { hour: "numeric", minute: "2-digit" });
  const yours = (iso: string) => {
    if (!mine || mine === tz) return "";
    const l = fmt(iso, mine, { hour: "numeric", minute: "2-digit" });
    return l !== time(iso) ? l : "";
  };
  const long = (iso: string) =>
    fmt(iso, tz, {
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  if (!cal.open && !cal.host)
    return (
      <section className="fb-card">
        <p className="fb-p">
          {cal.floor.name} isn&apos;t taking bookings online right now.{" "}
          {member
            ? "Come up to the floor and ask at the front desk."
            : "Ask them for a time, or for a link to come in."}
        </p>
        {member && (
          <a className="fb-btn is-main" href={`/lobby/${encodeURIComponent(lobbyId)}`}>
            Go to {cal.floor.name}
          </a>
        )}
      </section>
    );

  if (done)
    return (
      <section className="fb-card">
        <h2 className="fb-h2">You&apos;re booked</h2>
        <p className="fb-p">
          <b>{long(done)}</b> {cal.zone}
          {yours(done) ? ` (${yours(done)} your time)` : ""}.
        </p>
        <p className="fb-p">
          The invite is on its way to <b>{email}</b>, and a reminder comes before it starts.{" "}
          {member
            ? "When it's time, come to the floor."
            : "When it's time, press the button in that email: it lets you in with just your name."}{" "}
          No app to install.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {member && (
            <a className="fb-btn is-main" href={`/lobby/${encodeURIComponent(lobbyId)}`}>
              Go to {cal.floor.name}
            </a>
          )}
          {cal.host && (
            <button
              className="fb-btn"
              onClick={() => {
                setDone("");
                setPick("");
                setName("");
                setEmail("");
                setNote("");
              }}
            >
              Book another
            </button>
          )}
        </div>
      </section>
    );

  const submit = async () => {
    if (!pick) return setErr("Pick a time.");
    setBusy(true);
    setErr("");
    const { status, j } = await call(`/floors/${encodeURIComponent(lobbyId)}/calendar/book`, {
      method: "POST",
      body: JSON.stringify({ start: pick, name, email, note, website: trap }),
    });
    setBusy(false);
    if (status === 429 && !j?.error) return setErr("Too many tries. Try again in a little while.");
    if (!j?.ok) {
      setErr(ERRORS[j?.error] || "Couldn't book that. Try again.");
      if (j?.error === "slot_taken") {
        setPick("");
        onBooked();
      }
      return;
    }
    setDone(pick);
    onBooked();
  };

  const times = cal.slots.filter((s) => dayKey(s) === day);
  return (
    <section className="fb-card">
      <h2 className="fb-h2">{cal.host ? "Book someone in" : "Pick a time"}</h2>
      {!cal.open && cal.host && (
        <p className="fb-note">Visitors can&apos;t book yet. You can, from here.</p>
      )}
      {cal.slots.length === 0 ? (
        <p className="fb-p">No open times right now.</p>
      ) : (
        <>
          <div className="fb-label">Day</div>
          <div className="fb-days">
            {days.map(([k, iso]) => (
              <button
                key={k}
                className={`fb-chip fb-day${day === k ? " is-on" : ""}`}
                onClick={() => {
                  setDay(k);
                  setPick("");
                }}
              >
                <span>{fmt(iso, tz, { weekday: "short" })}</span>
                <b>{fmt(iso, tz, { day: "numeric" })}</b>
                <span>{fmt(iso, tz, { month: "short" })}</span>
              </button>
            ))}
          </div>
          <div className="fb-label">
            Time{" "}
            <span>
              · {cal.slotMin} minutes, {cal.zone} time
            </span>
          </div>
          <div className="fb-times">
            {times.map((t) => (
              <button
                key={t}
                className={`fb-chip${pick === t ? " is-on" : ""}`}
                onClick={() => setPick(t)}
              >
                {time(t)}
                {yours(t) && <small>{yours(t)} yours</small>}
              </button>
            ))}
          </div>
          <div className="fb-row">
            <label className="fb-field">
              <span className="fb-label">{cal.host ? "Their name" : "Your name"}</span>
              <input
                className="fb-in"
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="fb-field">
              <span className="fb-label">{cal.host ? "Their email" : "Your email"}</span>
              <input
                className="fb-in"
                type="email"
                value={email}
                maxLength={200}
                placeholder="for the invite"
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          </div>
          <label className="fb-field">
            <span className="fb-label">What it&apos;s about (optional)</span>
            <input
              className="fb-in"
              value={note}
              maxLength={400}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <input
            aria-hidden
            tabIndex={-1}
            autoComplete="off"
            className="fb-trap"
            value={trap}
            onChange={(e) => setTrap(e.target.value)}
            name="website"
          />
          {err && <div className="fb-err">{err}</div>}
          <button className="fb-btn is-main" disabled={busy || !pick} onClick={submit}>
            {busy ? "Booking…" : pick ? `Book ${time(pick)}` : "Book"}
          </button>
        </>
      )}
    </section>
  );
}

function HostPanel({
  cal,
  lobbyId,
  onSaved,
  reload,
}: {
  cal: Cal;
  lobbyId: string;
  onSaved: (c: Cal) => void;
  reload: () => void;
}) {
  const s = cal.settings!;
  const [open, setOpen] = useState(cal.open);
  const [hostName, setHostName] = useState(cal.hostName);
  const [hostEmail, setHostEmail] = useState(cal.hostEmail || "");
  const [tz, setTz] = useState(s.tz || "America/Halifax");
  const [slotMin, setSlotMin] = useState(s.slotMin);
  const [hours, setHours] = useState<Hours>(s.hours);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState("");
  const [edit, setEdit] = useState(!cal.open);

  const save = async (patch?: Record<string, unknown>) => {
    setBusy(true);
    setMsg("");
    const { j } = await call(`/floors/${encodeURIComponent(lobbyId)}/calendar/settings`, {
      method: "POST",
      body: JSON.stringify({ open, hostName, hostEmail, tz, slotMin, hours, ...(patch || {}) }),
    });
    setBusy(false);
    if (!j?.ok) return setMsg("Couldn't save. Try again.");
    setMsg("Saved.");
    if (typeof j.open === "boolean") setOpen(j.open);
    reload();
  };
  void onSaved;

  const setDay = (d: string, on: boolean) =>
    setHours((h) => {
      const n = { ...h };
      if (on) n[d] = n[d]?.length ? n[d] : [["09:00", "17:00"]];
      else delete n[d];
      return n;
    });
  const setRange = (d: string, i: 0 | 1, v: string) =>
    setHours((h) => {
      const cur = h[d]?.[0] || ["09:00", "17:00"];
      const r: [string, string] = [cur[0], cur[1]];
      r[i] = v;
      return { ...h, [d]: [r] };
    });
  const copy = (what: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(what);
      setTimeout(() => setCopied(""), 1600);
    });
  };
  const share = `https://replyall.group/lobby/${lobbyId}/book`;
  // The short form a person can read out or type (middleware sends it on).
  const shortLink = `${lobbyId}.replyall.group/book`;
  const zoneLabel = ZONES.find(([z]) => z === tz)?.[1] || "Atlantic";
  const upcoming = cal.bookings || [];

  // What this is and how to hand it out, first.
  return (
    <section className="fb-card is-host">
      <div className="fb-hosthead">
        <h2 className="fb-h2">Your booking page</h2>
        <label className="fb-switch">
          <input
            type="checkbox"
            checked={open}
            disabled={busy}
            onChange={(e) => {
              setOpen(e.target.checked);
              void save({ open: e.target.checked });
            }}
          />
          <span>{open ? "Taking bookings" : "Not taking bookings"}</span>
        </label>
      </div>
      <p className="fb-note">
        Send this link to clients and prospects. They pick a time inside your hours below, with no
        account, and you both get a calendar invite. They&apos;re reminded the day before and 15
        minutes ahead.
      </p>
      <div className="fb-share">
        <a className="fb-share-link" href={share} target="_blank" rel="noopener noreferrer">
          {shortLink}
        </a>
        <button className="fb-share-btn" onClick={() => copy("share", `https://${shortLink}`)}>
          {copied === "share" ? "Copied" : "Copy link"}
        </button>
        <a className="fb-share-btn" href={share} target="_blank" rel="noopener noreferrer">
          See what they see ↗
        </a>
      </div>
      {!open && (
        <div className="fb-off">
          <span>Bookings are off, so the link shows &ldquo;not taking bookings&rdquo;.</span>
          <button
            className="fb-share-btn is-on"
            disabled={busy}
            onClick={() => {
              setOpen(true);
              void save({ open: true });
            }}
          >
            Turn bookings on
          </button>
        </div>
      )}
      <p className="fb-note fb-sub">
        Only you and your floor&apos;s admins see this panel. Set the hours people can book, how
        long a meeting is, and whose name they see.
      </p>

      {edit ? (
        <div className="fb-settings">
          <div className="fb-row">
            <label className="fb-field">
              <span className="fb-label">Who they meet</span>
              <input
                className="fb-in"
                value={hostName}
                maxLength={80}
                onChange={(e) => setHostName(e.target.value)}
              />
            </label>
            <label className="fb-field">
              <span className="fb-label">Send my copies to</span>
              <input
                className="fb-in"
                type="email"
                value={hostEmail}
                placeholder="your account's email"
                maxLength={200}
                onChange={(e) => setHostEmail(e.target.value)}
              />
            </label>
          </div>
          <div className="fb-row">
            <label className="fb-field">
              <span className="fb-label">Time zone</span>
              <select className="fb-in" value={tz} onChange={(e) => setTz(e.target.value)}>
                {ZONES.map(([z, l]) => (
                  <option key={z} value={z}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="fb-field">
              <span className="fb-label">Length</span>
              <select
                className="fb-in"
                value={slotMin}
                onChange={(e) => setSlotMin(Number(e.target.value))}
              >
                {[15, 20, 30, 45, 60, 90].map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="fb-label">Hours ({zoneLabel})</div>
          <div className="fb-hours">
            {DAYS.map(([d, label]) => {
              const r = hours[d]?.[0];
              return (
                <div key={d} className={`fb-hour${r ? " is-on" : ""}`}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!r}
                      onChange={(e) => setDay(d, e.target.checked)}
                    />
                    {label}
                  </label>
                  {r ? (
                    <>
                      <select
                        className="fb-in"
                        value={r[0]}
                        onChange={(e) => setRange(d, 0, e.target.value)}
                      >
                        {HALF_HOURS.map((h) => (
                          <option key={h} value={h}>
                            {hhmm(h)}
                          </option>
                        ))}
                      </select>
                      <span>to</span>
                      <select
                        className="fb-in"
                        value={r[1]}
                        onChange={(e) => setRange(d, 1, e.target.value)}
                      >
                        {HALF_HOURS.map((h) => (
                          <option key={h} value={h}>
                            {hhmm(h)}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <span className="fb-closed">Closed</span>
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button className="fb-btn is-main" disabled={busy} onClick={() => void save()}>
              {busy ? "Saving…" : "Save"}
            </button>
            {cal.open && (
              <button className="fb-btn" onClick={() => setEdit(false)}>
                Done
              </button>
            )}
            {msg && <span className="fb-note">{msg}</span>}
          </div>
        </div>
      ) : (
        <p className="fb-p">
          {hostName} · {slotMin} minutes · {zoneLabel} time{" "}
          <button className="fb-mini" onClick={() => setEdit(true)}>
            Change hours
          </button>
        </p>
      )}

      <div className="fb-label" style={{ marginTop: 14 }}>
        Coming up
      </div>
      {upcoming.length === 0 ? (
        <p className="fb-note">Nothing booked yet.</p>
      ) : (
        <ul className="fb-list">
          {upcoming.map((b) => (
            <li key={b.id}>
              <div>
                <b>
                  {fmt(b.start, tz, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </b>{" "}
                {b.name} <span className="fb-dim">{b.email}</span>
                {b.note && <div className="fb-dim">“{b.note}”</div>}
              </div>
              <button
                className="fb-mini"
                onClick={async () => {
                  if (!window.confirm(`Cancel ${b.name}'s time? They'll get an email saying so.`))
                    return;
                  await call(`/floors/${encodeURIComponent(lobbyId)}/calendar/booking/${b.id}`, {
                    method: "DELETE",
                  });
                  reload();
                }}
              >
                Cancel
              </button>
            </li>
          ))}
        </ul>
      )}

      {cal.feed && (
        <details className="fb-feed">
          <summary>Put these in my Outlook or Google calendar</summary>
          <p className="fb-note">
            Subscribe to this private link once and every booking and floor event shows up on its
            own. Outlook: Add calendar → Subscribe from web. Google: Other calendars → From URL.
            Keep it to yourself; anyone with it sees your bookings.
          </p>
          <div className="fb-feedrow">
            <input className="fb-in" readOnly value={cal.feed} onFocus={(e) => e.target.select()} />
            <button className="fb-mini" onClick={() => copy("feed", cal.feed!)}>
              {copied === "feed" ? "Copied" : "Copy"}
            </button>
            <button
              className="fb-mini"
              onClick={() => {
                if (window.confirm("Make a new link? The old one stops working."))
                  void save({ newFeedKey: true });
              }}
            >
              New link
            </button>
          </div>
        </details>
      )}
    </section>
  );
}

function CancelBooking({ cancelKey, lobbyId }: { cancelKey: string; lobbyId: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done" | "gone" | "past" | "failed">("ask");
  const go = async () => {
    setState("busy");
    const { status, j } = await call(`/floors/calendar/cancel`, {
      method: "POST",
      body: JSON.stringify({ key: cancelKey }),
    });
    if (j?.ok) setState("done");
    else if (j?.error === "past") setState("past");
    else setState(status === 404 ? "gone" : "failed");
  };
  return (
    <section className="fb-card">
      {state === "done" ? (
        <>
          <h2 className="fb-h2">Cancelled</h2>
          <p className="fb-p">
            They&apos;ve been told. Please delete the invite from your calendar.
          </p>
          <a className="fb-btn is-main" href={`/lobby/${encodeURIComponent(lobbyId)}/book`}>
            Pick a new time
          </a>
        </>
      ) : state === "gone" ? (
        <p className="fb-p">That booking isn&apos;t here any more.</p>
      ) : state === "past" ? (
        <p className="fb-p">That time has already passed.</p>
      ) : (
        <>
          <h2 className="fb-h2">Cancel your booking?</h2>
          <p className="fb-p">The time opens up again and they get a note saying so.</p>
          {state === "failed" && (
            <p className="fb-err" role="alert">
              That didn&apos;t go through, so you&apos;re still booked. Try again in a moment.
            </p>
          )}
          <button className="fb-btn is-main" disabled={state === "busy"} onClick={go}>
            {state === "busy" ? "Cancelling…" : "Yes, cancel it"}
          </button>
        </>
      )}
    </section>
  );
}

const CSS = `
.fb-page{min-height:100%;padding:36px 16px 56px;box-sizing:border-box;color:#EEF3F9;
  background:radial-gradient(ellipse at 50% 0%,color-mix(in srgb,var(--fb-a) 14%,transparent),transparent 60%)}
.fb-col{max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.fb-head{display:flex;align-items:center;gap:16px;margin-bottom:4px}
.fb-logo{width:64px;height:64px;object-fit:contain;border-radius:12px;background:rgba(255,255,255,.05);padding:8px;border:1px solid rgba(255,255,255,.1)}
.fb-kicker{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--fb-a);font-weight:700}
.fb-h1{margin:4px 0 0;font-size:30px;line-height:1.15;font-weight:700}
.fb-h2{margin:0 0 10px;font-size:18px;font-weight:700}
.fb-card{background:rgba(10,24,44,.82);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:18px 18px 20px;display:flex;flex-direction:column;gap:10px}
.fb-card.is-host{border-color:color-mix(in srgb,var(--fb-a) 45%,transparent)}
.fb-hosthead{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.fb-hosthead .fb-h2{margin:0}
.fb-p{margin:0;font-size:14.5px;line-height:1.55;color:rgba(226,234,244,.92)}
.fb-note{margin:0;font-size:12.5px;line-height:1.5;color:rgba(170,186,206,.9)}
.fb-share{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0 6px;padding:10px 12px;border-radius:10px;background:rgba(239,159,39,.08);border:1px solid rgba(239,159,39,.35)}
.fb-share-link{flex:1 1 220px;min-width:0;font-size:16px;font-weight:700;color:#F6C36A;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fb-share-btn{appearance:none;cursor:pointer;display:inline-flex;align-items:center;padding:7px 12px;border-radius:8px;border:1px solid rgba(239,159,39,.5);background:transparent;color:#F6C36A;font:inherit;font-size:13px;font-weight:700;text-decoration:none;white-space:nowrap}
.fb-share-btn.is-on{background:#EF9F27;color:#14121F;border-color:#EF9F27}
.fb-off{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin:6px 0;padding:8px 12px;border-radius:10px;background:rgba(252,165,165,.08);border:1px solid rgba(252,165,165,.3);font-size:13px;color:#FCD5D5}
.fb-sub{margin-top:8px}
.fb-note a{color:var(--fb-a)}
.fb-dim{color:rgba(170,186,206,.8);font-size:12.5px}
.fb-label{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(170,186,206,.9)}
.fb-label span{letter-spacing:0;text-transform:none;font-weight:500}
.fb-days,.fb-times{display:flex;flex-wrap:wrap;gap:6px}
.fb-chip{appearance:none;cursor:pointer;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#EEF3F9;
  border-radius:9px;padding:8px 12px;font:inherit;font-size:13.5px;font-weight:600;display:flex;flex-direction:column;align-items:center;gap:1px}
.fb-chip small{font-size:10.5px;font-weight:400;opacity:.7}
.fb-day span{font-size:11px;opacity:.75;font-weight:500}.fb-day b{font-size:16px}
.fb-chip:hover{border-color:color-mix(in srgb,var(--fb-a) 60%,transparent)}
.fb-chip.is-on{background:color-mix(in srgb,var(--fb-a) 22%,transparent);border-color:var(--fb-a);color:#fff}
.fb-row{display:flex;gap:10px;flex-wrap:wrap}
.fb-field{display:flex;flex-direction:column;gap:5px;flex:1;min-width:200px}
.fb-in{appearance:none;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.16);color:#EEF3F9;border-radius:8px;padding:9px 11px;font:inherit;font-size:14px}
select.fb-in{appearance:auto;color-scheme:dark}
.fb-in:focus{outline:none;border-color:var(--fb-a)}
.fb-trap{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.fb-err{font-size:13px;color:#F2A49C}
.fb-btn{appearance:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;align-self:flex-start;text-decoration:none;
  border-radius:9px;padding:10px 18px;font:inherit;font-size:14px;font-weight:700;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#EEF3F9}
.fb-btn.is-main{background:var(--fb-a);border-color:var(--fb-a);color:#14121F}
.fb-btn:disabled{opacity:.55;cursor:default}
.fb-mini{appearance:none;cursor:pointer;margin-left:6px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.05);color:#EEF3F9;border-radius:6px;padding:2px 8px;font:inherit;font-size:12px;font-weight:600}
.fb-switch{display:inline-flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;cursor:pointer}
.fb-switch input{width:18px;height:18px;accent-color:var(--fb-a)}
.fb-settings{display:flex;flex-direction:column;gap:10px}
.fb-hours{display:flex;flex-direction:column;gap:6px}
.fb-hour{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px}
.fb-hour label{display:inline-flex;align-items:center;gap:7px;width:64px;font-weight:600}
.fb-hour input{accent-color:var(--fb-a)}
.fb-hour .fb-in{padding:6px 8px;font-size:13px}
.fb-closed{color:rgba(170,186,206,.7);font-size:12.5px}
.fb-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.fb-list li{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.04);font-size:13.5px}
.fb-feed summary{cursor:pointer;font-size:13px;font-weight:700;color:var(--fb-a);margin-top:6px}
.fb-feed{display:flex;flex-direction:column;gap:8px}
.fb-feedrow{display:flex;gap:6px;align-items:center;margin-top:8px}
.fb-feedrow .fb-in{flex:1;font-size:12px}
`;
