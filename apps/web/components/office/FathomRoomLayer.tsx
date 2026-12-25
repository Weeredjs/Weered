"use client";

// A Fathom case in a room on a Reply All floor (api routes/fathomLink.ts,
// lib/fathomRooms.ts). A floor admin linked to Fathom opens one of their cases:
// the team view (only while everyone here is linked to that workspace; paused
// for all when anyone else walks in) or the client deck (for whoever is here,
// the client too; someone who walks in later is shown it once the case's team
// says so). Each viewer loads Fathom's own page, minted for them, once.
// Nothing shows on Weered's own hosts.
import { useCallback, useEffect, useRef, useState } from "react";
import FathomAsk from "./FathomAsk";
import { createPortal } from "react-dom";
import { isProHost } from "@/lib/officeFloors";
import { deskFrameSrc } from "@/lib/fathomDesk";
import { useRoomSlot } from "@/lib/useRoomSlot";
import { onVeil, useEscape } from "@/lib/a11y";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Frame = {
  open: boolean;
  caseId?: string;
  client?: string;
  audience?: "team" | "client";
  by?: string;
  paused?: boolean;
  /** The client deck, for someone who walked in after it was opened. */
  wait?: boolean;
  /** For the case's team: who is waiting to be shown it. */
  asking?: { id: string; name: string }[];
};
type Case = {
  caseId: string;
  client: string;
  carrier?: string;
  renewalDate?: string;
  status?: string;
  clientDeck?: boolean;
};
type Me = { linked?: boolean; canHostClients?: boolean; deskUrl?: string; origin?: string };
type Pulse = {
  shown?: boolean;
  here?: { fathomUserId: string; name: string; where: string; section?: string | null }[];
  items?: { at: string; text: string; detail?: string | null; who?: string | null }[];
  people?: { id: string; name: string; guest: boolean }[];
};
type Draft = {
  subject: string;
  text: string;
  eml: string;
  fileName: string;
  to?: any[];
  pdfAttached?: boolean;
};
const FATHOM = "https://fathom.scotiablue.com";
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (!Number.isFinite(m)) return "";
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
};

const post = (path: string, body: unknown) =>
  fetch(`${API}${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, j: await r.json().catch(() => ({})) }));

export default function FathomRoomLayer({ roomId }: { roomId: string }) {
  const [on, setOn] = useState(false);
  const [frame, setFrame] = useState<Frame>({ open: false });
  const [me, setMe] = useState<Me>({});
  const [url, setUrl] = useState("");
  const [viewNote, setViewNote] = useState("");
  const [small, setSmall] = useState(false);
  const [picking, setPicking] = useState(false);
  const [cases, setCases] = useState<Case[] | null>(null);
  const [q, setQ] = useState("");
  const [audience, setAudience] = useState<"team" | "client">("client");
  const [pickNote, setPickNote] = useState("");
  // A member without Fathom: its buttons stay, and lead to FathomAsk (James 2026-12-06).
  const [ask, setAsk] = useState(false);
  // Fathom's workflow requests, in the same window (Fathom d30f5aa5; James: "desk now, Reply All next").
  const [flows, setFlows] = useState(false);
  const minted = useRef("");
  // The host's own Fathom desk, tablet size, on their screen only (Fathom
  // frames it for Reply All's two hosts, in its own partitioned session).
  const [desk, setDesk] = useState<"off" | "open" | "small">("off");
  const [pulse, setPulse] = useState<Pulse>({});
  // The client email from the room (api /fathom/room/email): never sent from here.
  const [mail, setMail] = useState(false);
  useEscape(picking, () => setPicking(false));
  useEscape(mail, () => setMail(false));
  const [mailPeople, setMailPeople] = useState<Set<string>>(new Set());
  const [mailTo, setMailTo] = useState("");
  const [mailCc, setMailCc] = useState("");
  const [mailNote, setMailNote] = useState("");
  const [mailBusy, setMailBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  // On a phone the two buttons take their own line under the room's tabs
  // instead of floating over them (James 2026-12-09: "A lot going on").
  const [phone, setPhone] = useState(false);
  const slot = useRoomSlot("tools", !phone);
  useEffect(() => {
    const mq = window.matchMedia("(max-width:700px)");
    const read = () => setPhone(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);

  useEffect(() => {
    if (!isProHost() || roomId.startsWith("mtg-")) return;
    let live = true;
    const de = document.documentElement;
    // A floor without Fathom (api lib/officeTenants.ts) shows none of it.
    fetch(`${API}/fathom/room?roomId=${encodeURIComponent(roomId)}`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((r) => r.json())
      .catch(() => null)
      .then((j) => {
        if (!live) return;
        if (j?.off) {
          de.setAttribute("data-office-fathom", "off");
          return;
        }
        setOn(true);
        return fetch(`${API}/fathom/me`, { credentials: "include", cache: "no-store" })
          .then((r) => r.json())
          .then((m) => live && setMe(m || {}));
      })
      .catch(() => {});
    return () => {
      live = false;
      if (de.getAttribute("data-office-fathom") === "off") de.removeAttribute("data-office-fathom");
    };
  }, [roomId]);

  // What's open here: asked once we're likely seated, then told live.
  useEffect(() => {
    if (!on) return;
    const ask = () =>
      fetch(`${API}/fathom/room?roomId=${encodeURIComponent(roomId)}`, {
        credentials: "include",
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((j) => j && typeof j.open === "boolean" && setFrame(j))
        .catch(() => {});
    const t1 = window.setTimeout(ask, 1500);
    const t2 = window.setTimeout(ask, 5000);
    const onCase = (e: Event) => {
      const m = (e as CustomEvent).detail;
      if (m?.roomId === roomId) setFrame(m);
    };
    window.addEventListener("weered:fathom:case", onCase);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("weered:fathom:case", onCase);
    };
  }, [on, roomId]);

  // A fresh single-use view for this viewer, each time the case opens or resumes.
  const mint = useCallback(async () => {
    setUrl("");
    setViewNote("Opening the case…");
    const { status, j } = await post("/fathom/room/view", { roomId }).catch(() => ({
      status: 0,
      j: {} as any,
    }));
    if (status === 200 && j?.url) {
      setUrl(String(j.url));
      setViewNote("");
    } else if (status === 409)
      setViewNote("Paused: someone here doesn't have access to this case.");
    else if (status === 429) setViewNote("Fathom is busy. Try again in a minute.");
    else setViewNote("The case couldn't be opened for you.");
  }, [roomId]);

  useEffect(() => {
    if (!frame.open) {
      minted.current = "";
      setUrl("");
      setSmall(false);
      return;
    }
    if (frame.wait) {
      minted.current = "";
      setUrl("");
      setViewNote(`${frame.by || "The host"} has been asked to show it to you.`);
      return;
    }
    if (frame.paused) {
      minted.current = "";
      setUrl("");
      setViewNote(
        "Paused: someone here doesn't have access to this case. It comes back when they leave.",
      );
      return;
    }
    const key = `${frame.caseId}:${frame.audience}`;
    if (minted.current === key) return;
    minted.current = key;
    void mint();
  }, [frame, mint]);

  // Who's on the case in Fathom and what was done lately (api /fathom/room/pulse):
  // for the case's own workspace only.
  useEffect(() => {
    if (!frame.open || !me.linked) return setPulse({});
    let off = false;
    const ask = () =>
      fetch(`${API}/fathom/room/pulse?roomId=${encodeURIComponent(roomId)}`, {
        credentials: "include",
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((j) => !off && setPulse(j || {}))
        .catch(() => {});
    void ask();
    const t = window.setInterval(ask, 15_000);
    return () => {
      off = true;
      window.clearInterval(t);
    };
  }, [frame.open, frame.caseId, me.linked, roomId]);

  const addrs = (v: string) =>
    v
      .split(/[,;\n]/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => {
        const m = x.match(/^(.*)<([^>]+)>$/);
        return m ? { name: m[1].trim() || undefined, email: m[2].trim() } : { email: x };
      });
  const writeEmail = async () => {
    setMailNote("");
    setMailBusy(true);
    const { status, j } = await post("/fathom/room/email", {
      roomId,
      people: [...mailPeople],
      to: addrs(mailTo),
      cc: addrs(mailCc),
    }).catch(() => ({ status: 0, j: {} as any }));
    setMailBusy(false);
    if (status === 200 && j?.eml) setDraft(j as Draft);
    else setMailNote(j?.message || "Fathom couldn't write the email.");
  };
  const saveDraft = () => {
    if (!draft) return;
    const bytes = Uint8Array.from(atob(draft.eml), (c) => c.charCodeAt(0));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes], { type: "message/rfc822" }));
    a.download = draft.fileName || "client-email.eml";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  const openPicker = async () => {
    setPicking(true);
    setPickNote("");
    if (cases) return;
    const r = await fetch(`${API}/fathom/cases`, {
      credentials: "include",
      cache: "no-store",
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (j?.ok) setCases(j.cases || []);
    else {
      setCases([]);
      setPickNote(
        j?.error === "not_linked"
          ? "relink"
          : "Your cases couldn't be loaded. Try again in a moment.",
      );
      // Fathom refused the link (it has dropped it): the room's buttons follow.
      if (j?.error === "not_linked") setMe((m) => ({ ...m, linked: false }));
    }
  };
  const openCase = async (c: Case) => {
    setPickNote("");
    const { status, j } = await post("/fathom/room/open", { roomId, caseId: c.caseId, audience });
    if (status === 200) {
      setPicking(false);
      if (j?.open) setFrame(j);
    } else setPickNote(j?.message || "That case couldn't be opened here.");
  };
  const answer = (userId: string, yes: boolean) =>
    void post("/fathom/room/show", { roomId, userId, yes }).catch(() => {});
  const closeCase = async () => {
    const { status, j } = await post("/fathom/room/close", { roomId });
    if (status !== 200) setViewNote(j?.message || "Only the host can close it.");
  };

  if (!on) return null;
  const shown = (cases || []).filter(
    (c) => !q || `${c.client} ${c.carrier || ""}`.toLowerCase().includes(q.toLowerCase()),
  );

  const bar =
    me.linked && !frame.open ? (
      <div className="frl-bar">
        <button
          className="frl-pill"
          onClick={() => setDesk(desk === "open" ? "small" : "open")}
          title="Your own Fathom desk, on your screen only"
        >
          <img src="/brand/replyall/fathom.png" alt="" width={18} height={18} /> My Fathom desk
        </button>
        <button
          className="frl-pill"
          onClick={() => void openPicker()}
          title="Open one of your Fathom cases for everyone in this room"
        >
          <span>
            Bring a case<span className="frl-long"> to the room</span>
          </span>
        </button>
      </div>
    ) : !me.linked && !!me.origin && !frame.open ? (
      <div className="frl-bar">
        <button className="frl-pill" onClick={() => setAsk(true)} title="Fathom, for your firm">
          <img src="/brand/replyall/fathom.png" alt="" width={18} height={18} /> My Fathom desk
        </button>
        <button className="frl-pill" onClick={() => setAsk(true)} title="Fathom, for your firm">
          <span>
            Bring a case<span className="frl-long"> to the room</span>
          </span>
        </button>
      </div>
    ) : null;

  return (
    <>
      {/* On a phone the bar sits in the page itself (a line of its own); on a
          computer, in the room's toolbar beside Arsenal (lib/useRoomSlot.ts). */}
      {phone && bar}
      {!phone &&
        slot &&
        bar &&
        createPortal(<div className="frl-bar in-slot">{bar.props.children}</div>, slot)}
      {createPortal(
        <>
          <style>{CSS}</style>
          {!phone && !slot && bar}
          {ask && <FathomAsk onClose={() => setAsk(false)} />}

          {me.linked && desk !== "off" && (
            <div
              className={"frl-desk" + (desk === "small" ? " is-small" : "")}
              role="region"
              aria-label="Your Fathom desk"
            >
              <div className="frl-head">
                <img src="/brand/replyall/fathom.png" alt="" width={18} height={18} />
                <b>Your Fathom desk</b>
                <span className="frl-by">only you see this</span>
                <span style={{ flex: 1 }} />
                <button className="frl-btn" onClick={() => void openPicker()}>
                  Bring a case to the room
                </button>
                <button
                  className="frl-btn"
                  aria-pressed={flows}
                  title="Ask Fathom to build a workflow: where it starts, where it ends"
                  onClick={() => setFlows((v) => !v)}
                >
                  {flows ? "Back to the desk" : "Workflows"}
                </button>
                <button
                  className="frl-btn"
                  onClick={() => setDesk(desk === "small" ? "open" : "small")}
                >
                  {desk === "small" ? "Show" : "Minimize"}
                </button>
                <button
                  className="frl-x"
                  onClick={() => setDesk("off")}
                  aria-label="Close your desk"
                >
                  ×
                </button>
              </div>
              <iframe
                key={flows ? "flows" : "desk"}
                className="frl-frame"
                src={deskFrameSrc(me.origin || FATHOM, me.deskUrl, flows)}
                title="Your Fathom desk"
                referrerPolicy="no-referrer"
                allow="clipboard-write"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals"
              />
            </div>
          )}

          {picking && (
            <div
              className="frl-scrim"
              role="presentation"
              onClick={onVeil(() => setPicking(false))}
            >
              <div
                className="frl-pick"
                role="dialog"
                aria-modal="true"
                aria-label="Open a Fathom case"
              >
                <div className="frl-head">
                  <b>Open a Fathom case in this room</b>
                  <button className="frl-x" onClick={() => setPicking(false)} aria-label="Close">
                    ×
                  </button>
                </div>
                <div className="frl-aud">
                  <label className={audience === "client" ? "is-on" : ""}>
                    <input
                      type="radio"
                      checked={audience === "client"}
                      onChange={() => setAudience("client")}
                    />
                    <span>
                      <b>Client deck</b>
                      <small>
                        For everyone here, the client too, as the client&apos;s own link shows it.
                        If someone walks in later, you&apos;re asked first.
                      </small>
                    </span>
                  </label>
                  <label className={audience === "team" ? "is-on" : ""}>
                    <input
                      type="radio"
                      checked={audience === "team"}
                      onChange={() => setAudience("team")}
                    />
                    <span>
                      <b>Team view</b>
                      <small>
                        Only while everyone here is linked to your Fathom workspace. Pauses if
                        anyone else walks in.
                      </small>
                    </span>
                  </label>
                </div>
                <input
                  className="frl-q"
                  placeholder="Search your cases"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                <div className="frl-list">
                  {cases === null && <p className="frl-note">Loading your cases…</p>}
                  {cases?.length === 0 && !pickNote && (
                    <p className="frl-note">No cases on your desk.</p>
                  )}
                  {shown.map((c) => {
                    const blocked = audience === "client" && (!c.clientDeck || !me.canHostClients);
                    return (
                      <button
                        key={c.caseId}
                        className="frl-case"
                        disabled={blocked}
                        onClick={() => void openCase(c)}
                      >
                        <b>{c.client}</b>
                        <small>
                          {[
                            c.carrier,
                            c.renewalDate && `renews ${String(c.renewalDate).slice(0, 10)}`,
                            c.status,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          {audience === "client" && !c.clientDeck ? " · no client deck yet" : ""}
                        </small>
                      </button>
                    );
                  })}
                </div>
                {pickNote === "relink" ? (
                  <p className="frl-note frl-warn">
                    Fathom didn&apos;t accept your link any more, so it&apos;s been undone.{" "}
                    <a
                      href={`/api/fathom/link?next=${encodeURIComponent(window.location.pathname + window.location.search)}`}
                      style={{ color: "#F6C36A", fontWeight: 700 }}
                    >
                      Link your Fathom desk again
                    </a>{" "}
                    and your cases come back.
                  </p>
                ) : (
                  pickNote && <p className="frl-note frl-warn">{pickNote}</p>
                )}
              </div>
            </div>
          )}

          {frame.open && small && (
            <button className="frl-pill is-left" onClick={() => setSmall(false)}>
              <img src="/brand/replyall/fathom.png" alt="" width={18} height={18} />{" "}
              {frame.client || "A case"} ·{" "}
              {frame.asking?.length ? `${frame.asking[0].name} is waiting` : "Show the case"}
            </button>
          )}

          {/* Minimized, the case stays loaded but hidden: a room view opens once,
          so taking its frame away and back would show it closed. */}
          {frame.open && (
            <div
              className={"frl-stage" + (frame.wait ? " is-wait" : "")}
              role="region"
              aria-label="Fathom case"
              style={small ? { display: "none" } : undefined}
            >
              <div className="frl-head">
                <img src="/brand/replyall/fathom.png" alt="" width={20} height={20} />
                <b>{frame.client || "A case is open here"}</b>
                <span className="frl-tag">
                  {frame.audience === "team" ? "Team view" : "Client deck"}
                </span>
                <span className="frl-by">opened by {frame.by}</span>
                <span style={{ flex: 1 }} />
                {url && (
                  <button
                    className="frl-btn"
                    onClick={() => void mint()}
                    title="Load the case again"
                  >
                    Reload
                  </button>
                )}
                {pulse.shown && frame.audience && (
                  <button
                    className="frl-btn"
                    onClick={() => {
                      setMail(true);
                      setDraft(null);
                      setMailNote("");
                    }}
                  >
                    Draft the email
                  </button>
                )}
                <button className="frl-btn" onClick={() => setSmall(true)}>
                  Minimize
                </button>
                {me.linked && (
                  <button className="frl-btn frl-close" onClick={() => void closeCase()}>
                    Close for everyone
                  </button>
                )}
              </div>
              {frame.asking?.map((a) => (
                <div key={a.id} className="frl-ask" role="status">
                  <span>
                    <b>{a.name}</b> walked in after you opened this.
                  </span>
                  <button className="frl-btn frl-close" onClick={() => answer(a.id, true)}>
                    Show them the deck
                  </button>
                  <button className="frl-btn" onClick={() => answer(a.id, false)}>
                    Not now
                  </button>
                </div>
              ))}
              <div className="frl-body">
                {url ? (
                  <iframe
                    key={url}
                    className="frl-frame"
                    src={url}
                    title={`Fathom: ${frame.client}`}
                    referrerPolicy="no-referrer"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
                  />
                ) : (
                  <div className="frl-wait">{viewNote}</div>
                )}
                {pulse.shown && (
                  <aside className="frl-pulse" aria-label="On this case">
                    <div className="frl-pulse-h">On this case now</div>
                    {pulse.here?.length ? (
                      pulse.here.map((p) => (
                        <div key={p.fathomUserId} className="frl-here">
                          <span className="frl-live" aria-hidden />
                          <b>{p.name}</b>
                          <small>
                            {p.where === "composer"
                              ? `in the composer${p.section ? `: ${p.section}` : ""}`
                              : "on the case"}
                          </small>
                        </div>
                      ))
                    ) : (
                      <p className="frl-note">Nobody has it open in Fathom.</p>
                    )}
                    <div className="frl-pulse-h" style={{ marginTop: 14 }}>
                      Activity
                    </div>
                    {pulse.items?.length ? (
                      pulse.items.map((it, i) => (
                        <div key={i} className="frl-act">
                          <span>{it.text}</span>
                          <small>{[it.who, ago(it.at)].filter(Boolean).join(" · ")}</small>
                        </div>
                      ))
                    ) : (
                      <p className="frl-note">Nothing yet.</p>
                    )}
                  </aside>
                )}
              </div>
            </div>
          )}
          {mail && (
            <div className="frl-scrim" role="presentation" onClick={onVeil(() => setMail(false))}>
              <div
                className="frl-pick"
                role="dialog"
                aria-modal="true"
                aria-label="Draft the client email"
              >
                <div className="frl-head">
                  <b>The client email · {frame.client}</b>
                  <button className="frl-x" onClick={() => setMail(false)} aria-label="Close">
                    ×
                  </button>
                </div>
                {!draft ? (
                  <>
                    <p className="frl-note">
                      Fathom writes it as its composer&apos;s Mail to client does. You get a draft
                      to send from your own mail; nothing is sent from here.
                    </p>
                    <div className="frl-pulse-h">To: people in this room</div>
                    <div className="frl-people">
                      {(pulse.people || []).length ? (
                        (pulse.people || []).map((p) => (
                          <label key={p.id} className={p.guest ? "is-off" : ""}>
                            <input
                              type="checkbox"
                              disabled={p.guest}
                              checked={mailPeople.has(p.id)}
                              onChange={() =>
                                setMailPeople((cur) => {
                                  const n = new Set(cur);
                                  if (n.has(p.id)) n.delete(p.id);
                                  else n.add(p.id);
                                  return n;
                                })
                              }
                            />
                            {p.name}
                            {p.guest && <small> · a guest: type their address below</small>}
                          </label>
                        ))
                      ) : (
                        <p className="frl-note">Nobody else is here.</p>
                      )}
                    </div>
                    <div className="frl-pulse-h">To: others</div>
                    <input
                      className="frl-q"
                      placeholder="name@firm.ca, Pat Lee <pat@client.ca>"
                      value={mailTo}
                      onChange={(e) => setMailTo(e.target.value)}
                    />
                    <div className="frl-pulse-h">Cc</div>
                    <input
                      className="frl-q"
                      placeholder="Optional"
                      value={mailCc}
                      onChange={(e) => setMailCc(e.target.value)}
                    />
                    <button
                      className="frl-btn frl-close"
                      disabled={mailBusy}
                      onClick={() => void writeEmail()}
                    >
                      {mailBusy ? "Fathom is writing…" : "Write the email"}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="frl-pulse-h">Subject</div>
                    <b>{draft.subject}</b>
                    <pre className="frl-mail">{draft.text}</pre>
                    {draft.pdfAttached && <p className="frl-note">The deck PDF is attached.</p>}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button className="frl-btn frl-close" onClick={saveDraft}>
                        Save the draft (.eml)
                      </button>
                      <button
                        className="frl-btn"
                        onClick={() =>
                          void navigator.clipboard?.writeText(`${draft.subject}\n\n${draft.text}`)
                        }
                      >
                        Copy the email
                      </button>
                      <button className="frl-btn" onClick={() => setDraft(null)}>
                        Change recipients
                      </button>
                    </div>
                    <p className="frl-note">
                      Open the .eml and it opens in your mail as a draft, addressed, ready for you
                      to send.
                    </p>
                  </>
                )}
                {mailNote && <p className="frl-note frl-warn">{mailNote}</p>}
              </div>
            </div>
          )}
        </>,
        document.body,
      )}
    </>
  );
}

const CSS = `
.frl-pill{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:70;display:inline-flex;align-items:center;gap:8px;padding:9px 16px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;color:#F6C36A;background:rgba(10,29,53,.96);border:1px solid rgba(239,159,39,.55);border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.frl-pill img{border-radius:4px}
.frl-scrim{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(3,10,22,.6)}
.frl-pick{width:min(560px,94vw);max-height:84vh;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:14px;background:#0C2140;border:1px solid #1E3A5F;color:#EEF3F9;box-shadow:0 20px 50px rgba(0,0,0,.5)}
.frl-head{display:flex;align-items:center;gap:10px}
.frl-head b{font-size:15px}
.frl-x{margin-left:auto;font-size:20px;line-height:1;cursor:pointer;color:rgba(233,238,245,.6);background:none;border:0}
.frl-aud{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.frl-aud label{display:flex;gap:8px;padding:10px;border-radius:10px;cursor:pointer;border:1px solid rgba(255,255,255,.1);background:rgba(6,20,42,.6)}
.frl-aud label.is-on{border-color:rgba(239,159,39,.6);background:rgba(239,159,39,.08)}
.frl-aud input{accent-color:#EF9F27;margin-top:3px}
.frl-aud b{display:block;font-size:14px}
.frl-aud small{display:block;font-size:12px;line-height:1.35;color:rgba(233,238,245,.62)}
.frl-q{padding:9px 10px;font:inherit;font-size:14px;color:#fff;background:rgba(6,20,42,.85);border:1px solid rgba(255,255,255,.14);border-radius:8px;outline:none}
.frl-list{display:flex;flex-direction:column;gap:4px;overflow:auto;min-height:80px}
.frl-case{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:9px 10px;text-align:left;font:inherit;cursor:pointer;color:#EEF3F9;background:transparent;border:1px solid transparent;border-radius:8px}
.frl-case:hover:not(:disabled){border-color:rgba(239,159,39,.45);background:rgba(239,159,39,.06)}
.frl-case:disabled{opacity:.45;cursor:not-allowed}
.frl-case b{font-size:14px}
.frl-case small{font-size:12px;color:rgba(233,238,245,.6)}
.frl-note{margin:0;font-size:13px;color:rgba(233,238,245,.65)}
.frl-warn{color:#F6C36A}
.frl-stage{position:fixed;left:50%;top:52%;transform:translate(-50%,-50%);z-index:75;width:min(1280px,94vw);height:min(860px,86vh);display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:#0A1D35;border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.frl-stage > .frl-head{padding:8px 12px;background:#0C2140;border-bottom:1px solid #1E3A5F;color:#EEF3F9}
.frl-stage > .frl-head img{border-radius:4px}
.frl-stage.is-wait{top:auto;bottom:76px;transform:translateX(-50%);width:min(560px,94vw);height:auto}
.frl-ask{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 12px;font-size:13.5px;color:#EEF3F9;background:rgba(239,159,39,.14);border-bottom:1px solid rgba(239,159,39,.35)}
.frl-ask span{flex:1 1 200px}
.frl-tag{padding:2px 8px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#14121F;background:#EF9F27;border-radius:999px}
.frl-by{font-size:12px;color:rgba(233,238,245,.55)}
.frl-btn{padding:5px 10px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;color:#F6C36A;background:transparent;border:1px solid rgba(239,159,39,.45);border-radius:8px}
.frl-close{color:#14121F;background:#EF9F27;border-color:#EF9F27}
.frl-frame{flex:1;width:100%;min-width:0;border:0;background:#fff}
.frl-bar{position:fixed;left:150px;bottom:18px;z-index:70;display:flex;gap:8px}
.frl-pill.is-left{left:150px;transform:none}
@media (max-width:700px){.frl-bar,.frl-pill.is-left{left:12px;bottom:70px}
.weered-center-body>.frl-bar{position:static;order:1;flex-shrink:0;padding:8px 50px 8px 12px;gap:8px;border-top:1px solid rgba(255,255,255,.07)}
.weered-center-body>.frl-bar .frl-long{display:none}
.weered-center-body>.frl-bar .frl-pill{flex:1 1 0;min-width:0;justify-content:center;padding:7px 10px;font-size:12.5px;white-space:nowrap;box-shadow:none}}
.frl-bar .frl-pill{position:static;transform:none}
.frl-bar.in-slot{position:static;display:flex;gap:6px}
.frl-bar.in-slot .frl-pill{padding:4px 10px;font-size:12px;box-shadow:none;gap:6px}
.frl-bar.in-slot .frl-pill img{width:14px;height:14px}
.frl-body{flex:1;display:flex;min-height:0}
.frl-pulse{width:250px;flex-shrink:0;overflow:auto;padding:12px;background:#0C2140;border-left:1px solid #1E3A5F;color:#EEF3F9}
.frl-pulse-h{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(233,238,245,.55);margin-bottom:6px}
.frl-here{display:grid;grid-template-columns:10px 1fr;column-gap:7px;align-items:center;padding:4px 0}
.frl-here small{grid-column:2;font-size:11.5px;color:rgba(233,238,245,.6)}
.frl-live{width:8px;height:8px;border-radius:50%;background:#3fb950;box-shadow:0 0 0 3px rgba(63,185,80,.2)}
.frl-act{display:flex;flex-direction:column;gap:1px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:12.5px;line-height:1.35}
.frl-act small{font-size:11px;color:rgba(233,238,245,.5)}
.frl-desk{position:fixed;right:18px;bottom:72px;z-index:76;width:min(900px,96vw);height:min(640px,78vh);display:flex;flex-direction:column;border-radius:16px;overflow:hidden;background:#0A1D35;border:1px solid rgba(239,159,39,.45);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.frl-desk > .frl-head{padding:7px 10px;background:#0C2140;border-bottom:1px solid #1E3A5F;color:#EEF3F9}
.frl-desk > .frl-head img{border-radius:4px}
.frl-desk.is-small{height:auto}
.frl-desk.is-small .frl-frame{display:none}
@media (max-width:900px){.frl-pulse{display:none}}
.frl-people{display:flex;flex-direction:column;gap:4px;max-height:150px;overflow:auto}
.frl-people label{display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer}
.frl-people label.is-off{opacity:.6;cursor:default}
.frl-people small{font-size:11.5px;color:rgba(233,238,245,.55)}
.frl-people input{accent-color:#EF9F27}
.frl-mail{margin:0;max-height:38vh;overflow:auto;padding:10px;white-space:pre-wrap;font:inherit;font-size:13px;line-height:1.45;color:#EEF3F9;background:rgba(6,20,42,.7);border:1px solid rgba(255,255,255,.1);border-radius:8px}
.frl-wait{flex:1;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font-size:15px;color:rgba(233,238,245,.75)}
@media (max-width:700px){.frl-aud{grid-template-columns:1fr}.frl-by{display:none}
.frl-stage>.frl-head{flex-wrap:wrap;gap:6px}.frl-stage>.frl-head>b{flex:1 1 60%}.frl-stage .frl-btn{white-space:nowrap}.frl-ask span{flex-basis:100%}}
`;
