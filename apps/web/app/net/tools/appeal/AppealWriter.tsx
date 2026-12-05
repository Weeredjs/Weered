"use client";

// Reply All's renewal appeal tool (api routes/officeAppeal.ts drafts; the
// grounds and tones match lib/appealLetter.ts there). James 2026-12-04: "It is
// just to appeal renewals": the broker's letter to the carrier's underwriter.
// Signed-in members, ten letters a day. What's typed goes to the model to draft
// the letter and is stored nowhere.
import { useEffect, useState } from "react";
import { PC_CSS } from "../paycheque/PaychequeCalc";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

const GROUNDS: [string, string][] = [
  ["large_claim", "A large claim has ended, won't recur, or belongs in pooling"],
  ["trend", "Trend is higher than the experience or the market supports"],
  ["tlr", "Target loss ratio is too high for this group"],
  ["credibility", "Too much weight on the manual rate"],
  ["reserves", "IBNR or reserves are overstated"],
  ["recent", "Recent months' claims are running lower"],
  ["pooling_charge", "The pooling charge rose out of line"],
  ["history", "Long, profitable history with the carrier"],
  ["design", "The client will make plan changes"],
  ["market", "The client will take the plan to market"],
];
const TONES: [string, string][] = [
  ["collaborative", "Collaborative: ask for a revised offer"],
  ["firm", "Firm: revised offer, or the plan goes to market"],
];
const LINE_NAMES = [
  "Extended health",
  "Dental",
  "Life",
  "AD&D",
  "Dependent life",
  "LTD",
  "STD",
  "Critical illness",
];

type Line = { line: string; asked: string; target: string };
const START_LINES: Line[] = [
  { line: "Extended health", asked: "", target: "" },
  { line: "Dental", asked: "", target: "" },
];

export default function AppealWriter() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [carrier, setCarrier] = useState("");
  const [effective, setEffective] = useState("");
  const [lives, setLives] = useState("");
  const [lines, setLines] = useState<Line[]>(START_LINES);
  const [basis, setBasis] = useState("");
  const [grounds, setGrounds] = useState<string[]>([]);
  const [detail, setDetail] = useState("");
  const [outcome, setOutcome] = useState("");
  const [tone, setTone] = useState("collaborative");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [letter, setLetter] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem("weered_user") || "null");
      setSignedIn(!!(u && u.id && !u.isGuest));
    } catch {
      setSignedIn(false);
    }
  }, []);

  const setLine = (i: number, k: keyof Line, v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const toggle = (g: string) =>
    setGrounds((gs) => (gs.includes(g) ? gs.filter((x) => x !== g) : [...gs, g]));

  const draft = async () => {
    if (busy) return;
    if (!lines.some((l) => l.line.trim() && (l.asked.trim() || l.target.trim())))
      return setNote("Put in at least one line and the increase the carrier asked.");
    if (!grounds.length && detail.trim().length < 20)
      return setNote("Tick the grounds for the appeal, or describe them.");
    setBusy(true);
    setNote("");
    try {
      const r = await fetch(`${API}/office/tools/appeal`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          carrier,
          effective,
          lives,
          lines,
          basis,
          grounds,
          detail,
          outcome,
          tone,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (j?.ok && j.letter) {
        setLetter(String(j.letter));
        setCopied(false);
        setTimeout(
          () => document.getElementById("ap-letter")?.scrollIntoView({ behavior: "smooth" }),
          50,
        );
      } else if (r.status === 401) setSignedIn(false);
      else setNote(j?.message || "That didn't work. Try again in a minute.");
    } catch {
      setNote("That didn't work. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(letter);
      setCopied(true);
    } catch {
      setNote("Copy didn't work here: select the letter and copy it.");
    }
  };
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([letter.replace(/\n/g, "\r\n")], { type: "text/plain;charset=utf-8" }),
    );
    a.download = "renewal appeal.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const text = (label: string, value: string, set: (v: string) => void, hint: string) => (
    <label className="pc-field">
      <span className="pc-label">{label}</span>
      <span className="pc-input">
        <input value={value} onChange={(e) => set(e.target.value)} />
      </span>
      <span className="pc-hint">{hint}</span>
    </label>
  );

  return (
    <div className="pc ap">
      <style>{PC_CSS + AP_CSS}</style>
      <datalist id="ap-lines">
        {LINE_NAMES.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <form className="pc-in" onSubmit={(e) => (e.preventDefault(), void draft())}>
        <p className="pc-example">
          Leave out the client&apos;s name and policy number: the letter leaves a [space] for each.
          What you type is sent to our AI provider to draft the letter, and is not kept by Reply
          All.
        </p>
        <fieldset>
          <legend>The renewal</legend>
          <div className="pc-row">
            {text("Carrier", carrier, setCarrier, "as on the renewal")}
            {text("Renewal date", effective, setEffective, "the effective date")}
            {text("Lives", lives, setLives, "enrolled employees")}
          </div>
          <div className="ap-lines">
            <div className="ap-lines-head">
              <span>Line</span>
              <span>Increase asked</span>
              <span>Your target</span>
              <span />
            </div>
            {lines.map((l, i) => (
              <div key={i} className="ap-line">
                <input
                  list="ap-lines"
                  value={l.line}
                  onChange={(e) => setLine(i, "line", e.target.value)}
                  aria-label="Line"
                />
                <input
                  value={l.asked}
                  onChange={(e) => setLine(i, "asked", e.target.value)}
                  placeholder="+24%"
                  aria-label="Increase asked"
                />
                <input
                  value={l.target}
                  onChange={(e) => setLine(i, "target", e.target.value)}
                  placeholder="+9%"
                  aria-label="Your target"
                />
                <button
                  type="button"
                  className="ap-x"
                  aria-label="Remove this line"
                  onClick={() =>
                    setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))
                  }
                >
                  ×
                </button>
              </div>
            ))}
            {lines.length < 12 && (
              <button
                type="button"
                className="ap-add"
                onClick={() => setLines((ls) => [...ls, { line: "", asked: "", target: "" }])}
              >
                + Add a line
              </button>
            )}
          </div>
          <label className="pc-field">
            <span className="pc-label">The carrier&apos;s stated basis</span>
            <textarea
              className="ap-text"
              rows={4}
              value={basis}
              onChange={(e) => setBasis(e.target.value)}
            />
            <span className="pc-hint">
              what the renewal says: claims period, loss ratio, trend, target loss ratio,
              credibility, IBNR, pooling
            </span>
          </label>
        </fieldset>
        <fieldset>
          <legend>The appeal</legend>
          <div className="ap-grounds">
            {GROUNDS.map(([g, label]) => (
              <label key={g} className={`ap-ground${grounds.includes(g) ? " is-on" : ""}`}>
                <input type="checkbox" checked={grounds.includes(g)} onChange={() => toggle(g)} />
                {label}
              </label>
            ))}
          </div>
          <label className="pc-field">
            <span className="pc-label">Your detail and figures</span>
            <textarea
              className="ap-text"
              rows={5}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
            />
            <span className="pc-hint">
              for example: a $48,000 drug claim ended in August; the last 6 months ran at a 71% loss
              ratio; the client will move to a mandatory generic drug plan
            </span>
          </label>
          <div className="pc-row">
            {text("Asking for", outcome, setOutcome, "for example: health at +9%, dental at +4%")}
            <label className="pc-field">
              <span className="pc-label">Tone</span>
              <select value={tone} onChange={(e) => setTone(e.target.value)}>
                {TONES.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>
        {signedIn === false ? (
          <p className="pc-line">
            Sign in to draft a renewal appeal: free for members, ten a day.{" "}
            <a href="/login?lobby=commons&next=%2Ftools%2Fappeal" style={{ color: "#F6C36A" }}>
              Sign in or make an account
            </a>
          </p>
        ) : (
          <div className="pc-acts">
            <button type="submit" disabled={busy}>
              {busy
                ? "Drafting… (about 15 seconds)"
                : letter
                  ? "Draft it again"
                  : "Draft the appeal"}
            </button>
          </div>
        )}
        {note && <p className="cr-note">{note}</p>}
      </form>

      <section className="pc-out" id="ap-letter" aria-live="polite">
        {!letter ? (
          <>
            <p className="pc-who">WHAT MAKES A RENEWAL APPEAL WORK</p>
            <ul className="pc-notes">
              <li>
                Answer the carrier&apos;s own numbers. Underwriters move on their working, not on
                how the increase feels.
              </li>
              <li>
                A large claim that has ended, or that pooling should have absorbed, is the strongest
                single ground.
              </li>
              <li>
                Ask for the working: the claims period, trend, target loss ratio, credibility, IBNR
                and what was pooled.
              </li>
              <li>Name a target and a date, so the client can decide before the renewal date.</li>
              <li>Say you&apos;ll market the plan only if the client will.</li>
            </ul>
            <p className="pc-fine">
              For every figure in the renewal checked line by line, Fathom reads the renewal itself.
            </p>
          </>
        ) : (
          <>
            <p className="pc-who">YOUR DRAFT · EDIT IT HERE</p>
            <textarea
              className="ap-text ap-letter"
              value={letter}
              onChange={(e) => setLetter(e.target.value)}
              rows={28}
            />
            <div className="pc-acts">
              <button type="button" onClick={copy}>
                {copied ? "Copied" : "Copy"}
              </button>
              <button type="button" className="pc-ghost" onClick={save}>
                Download (.txt)
              </button>
              <button type="button" className="pc-ghost" onClick={() => window.print()}>
                Print
              </button>
            </div>
            <p className="pc-fine">
              Fill every [bracket] and check each figure against the renewal before it goes. Reply
              All keeps no copy.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

const AP_CSS = `
.ap-text{width:100%;box-sizing:border-box;padding:10px;font:inherit;font-size:15px;line-height:1.5;color:#fff;background:rgba(6,20,42,.85);border:1px solid rgba(255,255,255,.14);border-radius:8px;resize:vertical}
.ap-text:focus{border-color:#EF9F27;outline:none}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .ap-text{background:rgba(6,20,42,.85)!important;border:1px solid rgba(255,255,255,.14)!important;color:#fff!important;padding:10px!important}
.ap-letter{font-family:Georgia,"Times New Roman",serif;font-size:14.5px;min-height:420px}
.ap .pc-acts button:disabled{opacity:.6;cursor:progress}
.cr-note{margin:0!important;font-size:14px!important;color:#F6C36A!important}
.ap-lines{display:flex;flex-direction:column;gap:6px;margin:4px 0 12px}
.ap-lines-head,.ap-line{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) minmax(0,1fr) 30px;gap:8px;align-items:center}
.ap-lines-head span{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:rgba(233,238,245,.55)}
.ap-line input{min-width:0;padding:9px 10px;font:inherit;font-size:15px;color:#fff;background:rgba(6,20,42,.85);border:1px solid rgba(255,255,255,.14);border-radius:8px;outline:none}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .ap-line input{background:rgba(6,20,42,.85)!important;border:1px solid rgba(255,255,255,.14)!important;color:#fff!important;padding:9px 10px!important}
.ap-line input:focus{border-color:#EF9F27!important}
.ap-x{height:34px;font-size:18px;cursor:pointer;color:rgba(233,238,245,.55);background:transparent;border:1px solid rgba(255,255,255,.12);border-radius:8px}
.ap-add{align-self:flex-start;padding:6px 12px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;color:#F6C36A;background:transparent;border:1px dashed rgba(239,159,39,.5);border-radius:8px}
.ap-grounds{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:6px;margin-bottom:12px}
.ap-ground{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;font-size:14px;line-height:1.35;cursor:pointer;color:rgba(233,238,245,.85);border:1px solid rgba(255,255,255,.1);border-radius:8px;background:rgba(6,20,42,.5)}
.ap-ground.is-on{border-color:rgba(239,159,39,.6);background:rgba(239,159,39,.08)}
.ap-ground input{margin-top:2px;accent-color:#EF9F27}
@media print{
  .ap-letter{border:0!important;background:#fff!important;color:#111!important;height:auto;overflow:visible}
  .pc-who,.pc-fine{display:none!important}
}
`;
