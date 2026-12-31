"use client";

// Reply All's contact form. It goes through the same door as Weered's (api
// POST /contact: kept in Ops, emailed with the sender as reply-to), its
// message headed with where it came from and what it's about.
import { useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const TOPICS = [
  "A question",
  "A floor for my firm",
  "Insurer or MGA",
  "The name and the brand",
  "Something's broken",
  "Privacy",
  "Press",
];

export default function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState(TOPICS[0]);
  const [msg, setMsg] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  const send = async () => {
    if (!name.trim() || !email.trim() || !msg.trim()) return setErr("All three are needed.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setErr("That email doesn't look right.");
    if (msg.trim().length < 10) return setErr("Say a little more.");
    setBusy(true);
    setErr("");
    try {
      const r = await fetch(`${API}/contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          message: `[Reply All · ${topic}]\n\n${msg.trim()}`,
          website,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j?.ok) setSent(true);
      else if (r.status === 429) setErr("That's a lot of messages. Try again in an hour.");
      else setErr("That didn't send. Try again in a minute.");
    } catch {
      setErr("That didn't send. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <p className="net-note" role="status">
        Thanks, {name.trim().split(" ")[0] || "there"}. It&apos;s in, and you&apos;ll hear back by
        email.
      </p>
    );

  return (
    <form
      className="net-form"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label htmlFor="net-name">Your name</label>
      <input
        id="net-name"
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        autoComplete="name"
      />
      <label htmlFor="net-email">Your email</label>
      <input
        id="net-email"
        type="email"
        value={email}
        maxLength={254}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
      />
      <label htmlFor="net-topic">About</label>
      <select id="net-topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
        {TOPICS.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      <label htmlFor="net-msg">Message</label>
      <textarea
        id="net-msg"
        value={msg}
        maxLength={3900}
        onChange={(e) => setMsg(e.target.value)}
      />
      {/* People never see this; a bot fills it in. */}
      <input
        aria-hidden="true"
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }}
        name="website"
      />
      {err && (
        <p className="net-err" role="alert">
          {err}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "Sending…" : "Send"}
      </button>
      <p className="net-note">
        Please don&apos;t include a client&apos;s or plan member&apos;s personal or health
        information.
      </p>
    </form>
  );
}
