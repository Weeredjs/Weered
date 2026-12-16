"use client";

// The firm's public page, from its floor's front desk (James 2026-12-15). Its
// owner writes it and turns it on; anyone the firm has confirmed can put
// themselves on it, and nobody can put anyone else there (api
// routes/floorPage.ts). The page itself is app/net/firms/[id].
import { useCallback, useEffect, useRef, useState } from "react";
import Portal from "./Portal";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Page = {
  on: boolean;
  about: string;
  services: string[];
  places: string[];
  town: string;
  website: string;
  phone: string;
  email: string;
};
export type FirmPageState = {
  owner: boolean;
  on: boolean;
  /** Whether people can be on the page yet at all. */
  listing: boolean;
  me: boolean;
  page?: Page;
  people?: number;
  places?: [string, string][];
  booking?: boolean;
};

async function call(path: string, body?: object): Promise<any> {
  return fetch(`${API}/floors/${path}`, {
    method: body ? "POST" : "GET",
    credentials: "include",
    cache: "no-store",
    ...(body
      ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  })
    .then((r) => r.json())
    .catch(() => null);
}

/** What this person can do with the firm's page; null when it isn't theirs. */
export function useFirmPage(lobbyId: string, ask: boolean) {
  const [state, setState] = useState<FirmPageState | null>(null);
  useEffect(() => {
    if (!ask) return setState(null);
    let live = true;
    void call(`${encodeURIComponent(lobbyId)}/page`).then(
      (j) => live && setState(j?.ok ? (j as FirmPageState) : null),
    );
    return () => {
      live = false;
    };
  }, [lobbyId, ask]);
  return [state, setState] as const;
}

const DIDNT = "That didn't save. Nothing has changed. Try again.";

export default function FirmPageCard({
  lobbyId,
  floorName,
  state,
  onChange,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  state: FirmPageState;
  onChange: (s: FirmPageState) => void;
  onClose: () => void;
}) {
  const at = encodeURIComponent(lobbyId);
  const address = `https://replyall.group/firms/${at}`;
  const [f, setF] = useState(() => ({
    about: state.page?.about || "",
    services: (state.page?.services || []).join(", "),
    places: state.page?.places || [],
    town: state.page?.town || "",
    website: state.page?.website || "",
    phone: state.page?.phone || "",
    email: state.page?.email || "",
  }));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  // The box ticks as it's pressed, and goes back if the server says no.
  const [want, setWant] = useState<boolean | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Words typed and not saved aren't lost to a stray click beside the card.
  const leave = useCallback(() => {
    if (dirty && !window.confirm("Close without saving what you changed?")) return;
    onClose();
  }, [dirty, onClose]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && leave();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [leave]);
  useEffect(() => box.current?.focus(), []);

  const put = (k: keyof typeof f, v: any) => {
    setF((x) => ({ ...x, [k]: v }));
    setDirty(true);
    setNote(null);
  };
  const save = async (on?: boolean) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    const j = await call(`${at}/page`, { ...f, ...(on === undefined ? {} : { on }) });
    setBusy(false);
    if (!j?.ok) return setNote({ bad: true, text: j?.message || DIDNT });
    setDirty(false);
    onChange({ ...state, on: j.on, page: j.page });
    setNote({
      bad: false,
      text:
        on === true
          ? "Your page is on. Anyone can open it now."
          : on === false
            ? "Your page is off. Search engines can take a while to drop it."
            : "Saved.",
    });
  };
  const me = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    setWant(on);
    const j = await call(`${at}/page/me`, { on });
    setBusy(false);
    setWant(null);
    if (!j?.ok) return setNote({ bad: true, text: DIDNT });
    onChange({ ...state, me: j.me, people: (state.people || 0) + (j.me ? 1 : -1) });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* the address is there to select */
    }
  };
  const field = (
    k: "town" | "website" | "phone" | "email",
    label: string,
    ph: string,
    max: number,
  ) => (
    <label>
      <span>{label}</span>
      <input
        value={f[k]}
        placeholder={ph}
        maxLength={max}
        onChange={(e) => put(k, e.target.value)}
      />
    </label>
  );

  return (
    <Portal>
      <div
        className="ofc-pg"
        role="presentation"
        onMouseDown={(e) => e.target === e.currentTarget && leave()}
      >
        <style>{CSS}</style>
        <div
          ref={box}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={`${floorName}'s public page`}
          className="ofc-pg-box"
        >
          <button type="button" className="ofc-pg-x" aria-label="Close" onClick={leave}>
            ×
          </button>
          <h2>{state.owner ? "Your public page" : `${floorName}'s public page`}</h2>
          <p>
            {state.owner
              ? `One page about the firm that anyone can open, and search engines can list. Nothing on your floor shows on it: no rooms, no chat, ${state.listing ? "nobody's name but those who add themselves" : "nobody's name"}.`
              : "The firm's own page, open to anyone."}
          </p>
          {state.on ? (
            <div className="ofc-pg-link">
              <a href={`/firms/${at}`} target="_blank" rel="noopener">
                replyall.group/firms/{lobbyId}
              </a>
              <button type="button" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          ) : (
            <p className="ofc-pg-off">It&apos;s off. Only you can see what&apos;s written here.</p>
          )}

          {state.listing && (
            <label className="ofc-pg-me">
              <input
                type="checkbox"
                checked={want ?? state.me}
                disabled={busy}
                onChange={(e) => void me(e.target.checked)}
              />
              <span>
                <b>Show me on it</b>
                <small>
                  Your name, photo, title, designations and LinkedIn link, from your card. Only you
                  can add yourself, and you can take yourself off here.
                </small>
              </span>
            </label>
          )}

          {state.owner && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <label>
                <span>About the firm</span>
                <textarea
                  rows={6}
                  value={f.about}
                  maxLength={1500}
                  placeholder="Who you look after, how you work, and what a client gets from you."
                  onChange={(e) => put("about", e.target.value)}
                />
              </label>
              <label>
                <span>
                  What you do <small>separate with commas</small>
                </span>
                <input
                  value={f.services}
                  maxLength={600}
                  placeholder="Group benefits, Health spending accounts, Group retirement"
                  onChange={(e) => put("services", e.target.value)}
                />
              </label>
              <fieldset>
                <legend>Where you work</legend>
                <div className="ofc-pg-places">
                  {(state.places || []).map(([code, name]) => {
                    const on = f.places.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={on}
                        aria-label={name}
                        title={name}
                        onClick={() =>
                          put(
                            "places",
                            on ? f.places.filter((p) => p !== code) : [...f.places, code],
                          )
                        }
                      >
                        {code}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div className="ofc-pg-two">
                {field("town", "Town or city", "Halifax, Nova Scotia", 60)}
                {field("website", "Website", "yourfirm.ca", 200)}
                {field("phone", "Phone", "902-555-0148", 40)}
                {field("email", "Email", "hello@yourfirm.ca", 190)}
              </div>
              <p className="ofc-pg-small">
                Your logo, banner and colour come from your floor&apos;s Design.{" "}
                {state.booking
                  ? "Your calendar is open, so the page has a Book a meeting button."
                  : "Open your calendar to bookings and the page gets a Book a meeting button."}
              </p>
              <div className="ofc-pg-acts">
                {state.on ? (
                  <>
                    <button type="submit" className="is-main" disabled={busy || !dirty}>
                      {busy ? "One moment…" : "Save"}
                    </button>
                    <button type="button" disabled={busy} onClick={() => void save(false)}>
                      Turn it off
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="is-main"
                      disabled={busy}
                      onClick={() => void save(true)}
                    >
                      {busy ? "One moment…" : "Save and turn it on"}
                    </button>
                    <button type="submit" disabled={busy || !dirty}>
                      Save, keep it off
                    </button>
                  </>
                )}
              </div>
            </form>
          )}
          {note && (
            <p
              className={note.bad ? "ofc-pg-err" : "ofc-pg-ok"}
              role={note.bad ? "alert" : "status"}
            >
              {note.text}
            </p>
          )}
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
.ofc-pg{position:fixed;inset:0;z-index:9100;background:rgba(4,12,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:48px 14px 16px}
.ofc-pg-box{position:relative;width:min(600px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:20px;border-radius:14px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.55);display:flex;flex-direction:column;gap:12px;outline:none}
.ofc-pg-box h2{margin:0;padding-right:28px;font-size:20px}
.ofc-pg-box p{margin:0;font-size:14.5px;line-height:1.5;color:rgba(214,226,240,.92)}
.ofc-pg-x{position:absolute;top:10px;right:12px;background:none;border:none;color:rgba(170,186,206,.9);font-size:22px;line-height:1;cursor:pointer}
.ofc-pg-link{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;background:rgba(239,159,39,.08);border:1px solid rgba(239,159,39,.35)}
.ofc-pg-link a{flex:1 1 200px;min-width:0;font-size:15.5px;font-weight:700;color:#F6C36A;overflow-wrap:anywhere}
.ofc-pg-off{padding:9px 12px;border-radius:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12)}
.ofc-pg-me{display:flex;gap:10px;align-items:flex-start;padding:11px 12px;border-radius:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);cursor:pointer}
.ofc-pg-me input{flex:0 0 18px;width:18px;height:18px;margin:2px 0 0;accent-color:#EF9F27}
.ofc-pg-me span{display:flex;flex-direction:column;gap:2px;font-size:15px}
.ofc-pg-me small{font-size:13px;line-height:1.45;color:rgba(214,226,240,.8)}
.ofc-pg-box form{display:flex;flex-direction:column;gap:12px}
.ofc-pg-box form label{display:flex;flex-direction:column;gap:5px;min-width:0}
.ofc-pg-box form label>span,.ofc-pg-box legend{font-size:13.5px;font-weight:700;padding:0}
.ofc-pg-box form label small{font-weight:400;color:rgba(214,226,240,.75)}
.ofc-pg-box form input,.ofc-pg-box textarea{width:100%;box-sizing:border-box;padding:9px 11px;border-radius:8px;font:inherit;font-size:16px;color:#EEF3F9;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.2)}
.ofc-pg-box textarea{resize:vertical;min-height:120px;line-height:1.5}
.ofc-pg-box form input:focus,.ofc-pg-box textarea:focus{outline:2px solid #EF9F27;outline-offset:0}
.ofc-pg-box fieldset{margin:0;padding:0;border:0;min-width:0}
.ofc-pg-places{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.ofc-pg-box button{appearance:none;cursor:pointer;font:inherit}
.ofc-pg-places button,.ofc-pg-acts button,.ofc-pg-link button{min-height:38px;padding:0 13px;border-radius:8px;font-size:14px;font-weight:700;color:#EEF3F9;background:transparent;border:1px solid rgba(255,255,255,.24)}
.ofc-pg-places button[aria-pressed="true"],.ofc-pg-acts button.is-main{color:#14121F;background:#EF9F27;border-color:#EF9F27}
.ofc-pg-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ofc-pg-box .ofc-pg-small{font-size:13.5px;color:rgba(214,226,240,.8)}
.ofc-pg-acts{display:flex;flex-wrap:wrap;gap:8px}
.ofc-pg-acts button:disabled{opacity:.5;cursor:default}
.ofc-pg-box .ofc-pg-err{color:#F2A49C}
.ofc-pg-box .ofc-pg-ok{color:#9FE0B4}
@media (max-width:520px){.ofc-pg{padding:14px 10px}.ofc-pg-two{grid-template-columns:1fr}}
`;
