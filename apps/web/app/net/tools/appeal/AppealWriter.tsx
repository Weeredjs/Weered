"use client";

// Reply All's appeal-letter tool (api routes/officeAppeal.ts drafts; the form's
// choices match lib/appealLetter.ts there). Signed-in members, ten letters a
// day. What's typed goes to the model to draft the letter and is stored
// nowhere; the page says so, and asks people to leave names and numbers out
// (the letter leaves [brackets] for them).
import { useEffect, useState } from "react";
import { PC_CSS } from "../paycheque/PaychequeCalc";
import { authHeaders } from "@/lib/apiClient";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

const KINDS: [string, string][] = [
  ["ltd_denial", "Long-term disability claim denied"],
  ["ltd_termination", "Long-term disability benefits stopped"],
  ["std_denial", "Short-term disability or weekly indemnity denied"],
  ["drug", "Drug claim or special authorization declined"],
  ["health", "Health claim declined (paramedical, devices, hospital, vision)"],
  ["dental", "Dental claim or predetermination declined"],
  ["life_waiver", "Life insurance waiver of premium declined"],
  ["other", "Something else"],
];
const WRITERS: [string, string][] = [
  ["member", "The plan member"],
  ["advisor", "Broker or advisor"],
  ["sponsor", "Employer or administrator"],
];
const LEVELS: [string, string][] = [
  ["first", "First appeal"],
  ["second", "A further appeal"],
  ["final", "The insurer's final review"],
];

type Form = Record<string, string>;
const START: Form = {
  kind: "ltd_denial",
  writer: "advisor",
  level: "first",
  insurer: "",
  decisionDate: "",
  reasonGiven: "",
  whyWrong: "",
  enclosed: "",
  outcome: "",
};

export default function AppealWriter() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [f, setF] = useState<Form>(START);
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

  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));

  const draft = async () => {
    if (busy) return;
    if (f.reasonGiven.trim().length < 10) return setNote("Put in the reason the insurer gave.");
    if (f.whyWrong.trim().length < 20)
      return setNote("Say why the decision is wrong, or what's new.");
    setBusy(true);
    setNote("");
    try {
      const r = await fetch(`${API}/office/tools/appeal`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(f),
      });
      const j = await r.json().catch(() => ({}));
      if (j?.ok && j.letter) {
        setLetter(String(j.letter));
        setCopied(false);
        setTimeout(
          () => document.getElementById("ap-letter")?.scrollIntoView({ behavior: "smooth" }),
          50,
        );
      } else if (r.status === 401) {
        setSignedIn(false);
      } else setNote(j?.message || "That didn't work. Try again in a minute.");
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
    a.download = "appeal letter.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const area = (k: string, label: string, hint: string, rows: number) => (
    <label className="pc-field">
      <span className="pc-label">{label}</span>
      <textarea
        className="ap-text"
        rows={rows}
        value={f[k]}
        onChange={(e) => set(k, e.target.value)}
      />
      <span className="pc-hint">{hint}</span>
    </label>
  );
  const line = (k: string, label: string, hint: string) => (
    <label className="pc-field">
      <span className="pc-label">{label}</span>
      <span className="pc-input">
        <input value={f[k]} onChange={(e) => set(k, e.target.value)} />
      </span>
      <span className="pc-hint">{hint}</span>
    </label>
  );
  const pick = (k: string, label: string, opts: [string, string][]) => (
    <label className="pc-field">
      <span className="pc-label">{label}</span>
      <select value={f[k]} onChange={(e) => set(k, e.target.value)}>
        {opts.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="pc ap">
      <style>{PC_CSS + AP_CSS}</style>
      <form className="pc-in" onSubmit={(e) => (e.preventDefault(), void draft())}>
        <p className="pc-example">
          Leave out names, birth dates and policy or claim numbers: the letter leaves a [space] for
          each. What you type is sent to our AI provider to draft the letter, and is not kept by
          Reply All.
        </p>
        <fieldset>
          <legend>The decision</legend>
          <div className="pc-row">{pick("kind", "What the insurer decided", KINDS)}</div>
          <div className="pc-row">
            {line("insurer", "Insurer", "as on its letter")}
            {line("decisionDate", "Date of its decision", "as on its letter")}
          </div>
          {area(
            "reasonGiven",
            "The reason it gave",
            "copy it from the insurer's letter, word for word if you can",
            4,
          )}
        </fieldset>
        <fieldset>
          <legend>The appeal</legend>
          {area(
            "whyWrong",
            "Why it's wrong, and what's new",
            "the facts: what the treating providers say, what the insurer missed, what changed since",
            6,
          )}
          <div className="pc-row">
            {line("enclosed", "Enclosed", "the reports or forms going with the letter")}
            {line(
              "outcome",
              "Asking for",
              "for example: reinstate benefits from the date they stopped",
            )}
          </div>
          <div className="pc-row">
            {pick("writer", "Who is writing", WRITERS)}
            {pick("level", "Which appeal", LEVELS)}
          </div>
        </fieldset>
        {signedIn === false ? (
          <p className="pc-line">
            Sign in to draft a letter: it&apos;s free for members, ten a day.{" "}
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
                  : "Draft the letter"}
            </button>
          </div>
        )}
        {note && <p className="cr-note">{note}</p>}
      </form>

      <section className="pc-out" id="ap-letter" aria-live="polite">
        {!letter ? (
          <>
            <p className="pc-who">BEFORE YOU SEND AN APPEAL</p>
            <ul className="pc-notes">
              <li>
                The insurer&apos;s letter gives a deadline to appeal. Send well inside it, by a way
                you can prove.
              </li>
              <li>
                New medical evidence carries an appeal: the treating provider&apos;s notes on what
                the person can and can&apos;t do, not only the diagnosis.
              </li>
              <li>
                Ask for the complete claim file. The member is entitled to their own information.
              </li>
              <li>
                Once the insurer gives its final decision, the OmbudService for Life and Health
                Insurance (OLHI) reviews complaints for free.
              </li>
              <li>
                A lawsuit has its own time limit, and an appeal may not pause it. On a large
                disability claim, speak to a lawyer early.
              </li>
            </ul>
            <p className="pc-fine">A draft to check and edit, not legal advice.</p>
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
              Fill every [bracket], check each fact against the file, and read it as the insurer
              will. A draft to edit, not legal advice. Reply All keeps no copy.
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
@media print{
  .ap-letter{border:0!important;background:#fff!important;color:#111!important;height:auto;overflow:visible}
  .pc-who,.pc-fine{display:none!important}
}
`;
