"use client";

// The "move us in" form on the campaign pages (/gamerlaunch, /newworld,
// /private). It posts to the same /contact endpoint as weered.ca/contact, so
// each request is kept in Ops (Bug Reports, kind Contact) and emailed to
// james@ with the sender as reply-to. No new endpoint, no new table: the
// first line of the message says which page it came from.
import { useState } from "react";
import { apiBase } from "../app/apiBase";

type Props = {
  /** Which page, written on the first line of the message ("Gamer Launch"). */
  source: string;
  /** What the group is called on this page: "Guild", "Company", "Community". */
  groupWord: string;
  /** Placeholder for the game/server field. */
  gameHint: string;
  /** Placeholder for the free-text field. */
  noteHint: string;
  submitLabel: string;
};

export default function MoveInForm({ source, groupWord, gameHint, noteHint, submitLabel }: Props) {
  const [group, setGroup] = useState("");
  const [game, setGame] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // never seen by people; bots fill it
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!group.trim() || !name.trim() || !email.trim()) {
      setErr(`${groupWord} name, your name and an email, please.`);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErr("That email doesn't look right.");
      return;
    }
    setSending(true);
    setErr("");
    const message = [
      `[${source}] move-in request`,
      `${groupWord}: ${group.trim()}`,
      game.trim() ? `Game / server: ${game.trim()}` : "",
      note.trim() ? `\n${note.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      const res = await fetch(`${apiBase()}/contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), message, website }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j?.ok) setSent(true);
      else if (res.status === 429)
        setErr("Too many tries from here. Give it an hour, or email james@weered.ca.");
      else throw new Error(String(j?.error || res.status));
    } catch {
      setErr("That didn't go through. Email james@weered.ca and we'll set it up from there.");
    } finally {
      setSending(false);
    }
  }

  if (sent)
    return (
      <div className="mkt-form mkt-form-done" role="status">
        <strong>Got it.</strong> We'll build {group.trim() || "it"} and email you the link at{" "}
        {email.trim()}, usually the same day.
      </div>
    );

  return (
    <form className="mkt-form" onSubmit={send} noValidate>
      <div className="mkt-form-row">
        <label>
          <span>{groupWord} name</span>
          <input value={group} onChange={(e) => setGroup(e.target.value)} maxLength={80} required />
        </label>
        <label>
          <span>Game and server</span>
          <input
            value={game}
            onChange={(e) => setGame(e.target.value)}
            placeholder={gameHint}
            maxLength={120}
          />
        </label>
      </div>
      <div className="mkt-form-row">
        <label>
          <span>Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </label>
        <label>
          <span>Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={254}
            required
          />
        </label>
      </div>
      <label>
        <span>Anything we should know (optional)</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={noteHint}
          rows={3}
          maxLength={2000}
        />
      </label>
      <input
        className="mkt-form-hp"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        name="website"
      />
      {err && (
        <p className="mkt-form-err" role="alert">
          {err}
        </p>
      )}
      <button type="submit" className="mkt-cta-primary" disabled={sending}>
        {sending ? "Sending..." : submitLabel}
      </button>
    </form>
  );
}
