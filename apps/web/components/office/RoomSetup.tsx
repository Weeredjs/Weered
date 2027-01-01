"use client";

// Reply All's room setup: name the room, choose who's invited (contacts, a
// group chat), how invites go out (to each person, into the group chat), and
// how private it is. The room is made by POST /rooms; its door by PUT
// /office/rooms/:id/access (api lib/officeRoomAccess.ts); invites are ordinary
// messages from the member's own account.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Person = { id: string; name: string; avatar?: string | null };
type Group = { id: string; name: string | null; members: Person[] };
type Privacy = "open" | "private" | "confidential";

const PRIVACY: { id: Privacy; icon: string; title: string; line: string }[] = [
  { id: "open", icon: "◯", title: "Open", line: "Anyone on the floor can walk in." },
  {
    id: "private",
    icon: "🔒",
    title: "Private",
    line: "Hidden from everyone you didn't invite. The invited walk in; anyone else knocks.",
  },
  {
    id: "confidential",
    icon: "🛡",
    title: "Confidential",
    line: "Locked from the start, with a shield on the room list. Only the invited get in; a client without an account knocks and you decide.",
  },
];

const json = (path: string, init?: RequestInit) =>
  fetch(`${API}${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  }).then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }));

export default function RoomSetup({
  lobbyId,
  floorName,
  onClose,
  onMade,
}: {
  lobbyId: string;
  floorName: string;
  onClose: () => void;
  onMade: (roomId: string) => void;
}) {
  const [name, setName] = useState("");
  const [privacy, setPrivacy] = useState<Privacy>("private");
  const [contacts, setContacts] = useState<Person[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [picked, setPicked] = useState<Map<string, Person>>(new Map());
  const [group, setGroup] = useState<string>("");
  const [toEach, setToEach] = useState(true);
  const [toGroup, setToGroup] = useState(true);
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  // The phone's tab bar stays in view under this window: its buttons close it first.
  useEffect(() => {
    window.addEventListener("weered:sheets:clear", onClose);
    return () => window.removeEventListener("weered:sheets:clear", onClose);
  }, [onClose]);
  const [note, setNote] = useState("");

  useEffect(() => {
    void json("/friends").then(({ j }) =>
      setContacts(
        (Array.isArray(j?.friends) ? j.friends : [])
          .filter((f: any) => f?.id && f?.name)
          .map((f: any) => ({ id: String(f.id), name: String(f.name), avatar: f.avatar || null })),
      ),
    );
    void json("/groups").then(({ j }) =>
      setGroups(
        (Array.isArray(j?.threads) ? j.threads : []).map((t: any) => ({
          id: String(t.id),
          name: t.name || null,
          members: (t.members || []).map((m: any) => ({
            id: String(m.id),
            name: String(m.name || ""),
            avatar: m.avatar || null,
          })),
        })),
      ),
    );
  }, []);

  const me = useMemo(() => {
    try {
      return String(JSON.parse(localStorage.getItem("weered_user") || "{}")?.id || "");
    } catch {
      return "";
    }
  }, []);

  const groupName = (g: Group) =>
    g.name ||
    g.members
      .filter((m) => m.id !== me)
      .map((m) => m.name.split(" ")[0])
      .slice(0, 3)
      .join(", ");

  const toggle = (p: Person) =>
    setPicked((cur) => {
      const next = new Map(cur);
      if (next.has(p.id)) next.delete(p.id);
      else next.set(p.id, p);
      return next;
    });

  const pickGroup = (id: string) => {
    setGroup(id);
    const g = groups.find((x) => x.id === id);
    if (!g) return;
    setPicked((cur) => {
      const next = new Map(cur);
      for (const m of g.members) if (m.id !== me) next.set(m.id, m);
      return next;
    });
  };

  const shown = contacts.filter(
    (c) => !find.trim() || c.name.toLowerCase().includes(find.trim().toLowerCase()),
  );

  const make = async () => {
    const n = name.trim();
    if (!n) return setNote("Give the room a name.");
    setBusy(true);
    setNote("");
    try {
      const made = await json("/rooms", {
        method: "POST",
        body: JSON.stringify({ name: n, lobbyId, defaultModule: "voice" }),
      });
      if (!made.ok || !made.j?.id)
        throw new Error(made.j?.message || made.j?.error || "That room wasn't made.");
      const roomId = String(made.j.id);
      const allowed = [...picked.keys()];
      const door = await json(`/office/rooms/${encodeURIComponent(roomId)}/access`, {
        method: "PUT",
        body: JSON.stringify({ privacy, allowed }),
      });
      if (!door.ok)
        throw new Error("The room was made, but its door didn't set. Set it in the room.");
      const link = `${window.location.origin}/room/${roomId}`;
      const line = `I've opened "${n}" on ${floorName || "the floor"}. Come in: ${link}`;
      const sends: Promise<unknown>[] = [];
      if (toEach)
        for (const id of allowed)
          sends.push(
            json(`/dm/${encodeURIComponent(id)}`, {
              method: "POST",
              body: JSON.stringify({ body: line }),
            }),
          );
      if (toGroup && group)
        sends.push(
          json(`/groups/${encodeURIComponent(group)}/messages`, {
            method: "POST",
            body: JSON.stringify({ body: line }),
          }),
        );
      await Promise.allSettled(sends);
      onMade(roomId);
    } catch (e: any) {
      setNote(String(e?.message || "That didn't work. Try again."));
      setBusy(false);
    }
  };

  const body = (
    <div className="ofc-setup-veil" role="dialog" aria-modal="true" aria-label="Create a room">
      <div className="ofc-setup">
        <div className="ofc-setup-head">
          <div>
            <div className="ofc-setup-kicker">{floorName || "This floor"}</div>
            <h2>Create a room</h2>
          </div>
          <button type="button" className="ofc-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <label className="ofc-field-label" htmlFor="ofc-setup-name">
          Room name
        </label>
        <input
          id="ofc-setup-name"
          className="ofc-text"
          autoFocus
          maxLength={64}
          value={name}
          placeholder="Renewal finalization"
          onChange={(e) => setName(e.target.value)}
        />

        <div className="ofc-field-label" style={{ marginTop: 14 }}>
          How private
        </div>
        <div className="ofc-setup-privacy">
          {PRIVACY.map((p) => (
            <button
              key={p.id}
              type="button"
              className={"ofc-setup-card" + (privacy === p.id ? " is-on" : "")}
              aria-pressed={privacy === p.id}
              onClick={() => setPrivacy(p.id)}
            >
              <span className="ofc-setup-card-icon">{p.icon}</span>
              <b>{p.title}</b>
              <span>{p.line}</span>
            </button>
          ))}
        </div>

        <div className="ofc-field-label" style={{ marginTop: 14 }}>
          Who&apos;s invited
        </div>
        {groups.length > 0 && (
          <select
            className="ofc-text"
            value={group}
            onChange={(e) => pickGroup(e.target.value)}
            aria-label="Invite a group chat"
          >
            <option value="">Invite a group chat…</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {groupName(g)} ({g.members.length})
              </option>
            ))}
          </select>
        )}
        <input
          className="ofc-text"
          style={{ marginTop: 6 }}
          value={find}
          placeholder="Find a contact"
          aria-label="Find a contact"
          onChange={(e) => setFind(e.target.value)}
        />
        <div className="ofc-setup-people">
          {shown.length ? (
            shown.slice(0, 60).map((c) => (
              <button
                key={c.id}
                type="button"
                className={"ofc-setup-person" + (picked.has(c.id) ? " is-on" : "")}
                aria-pressed={picked.has(c.id)}
                onClick={() => toggle(c)}
              >
                {c.avatar ? <img src={c.avatar} alt="" /> : <span>{c.name[0]}</span>}
                {c.name}
              </button>
            ))
          ) : (
            <div className="ofc-nav-hint">
              {contacts.length ? "No one by that name." : "Your contacts show here."}
            </div>
          )}
        </div>
        {picked.size > 0 && (
          <div className="ofc-setup-chips">
            {[...picked.values()].map((p) => (
              <button key={p.id} type="button" className="ofc-setup-chip" onClick={() => toggle(p)}>
                {p.name} ✕
              </button>
            ))}
          </div>
        )}

        <div className="ofc-field-label" style={{ marginTop: 14 }}>
          Send the invite
        </div>
        <label className="ofc-setup-check">
          <input type="checkbox" checked={toEach} onChange={(e) => setToEach(e.target.checked)} />
          To each person, in a message
        </label>
        {group && (
          <label className="ofc-setup-check">
            <input
              type="checkbox"
              checked={toGroup}
              onChange={(e) => setToGroup(e.target.checked)}
            />
            Into the group chat
          </label>
        )}

        <div className="ofc-nav-hint" style={{ marginTop: 12 }}>
          The room and its chat stay on the floor until you close it, in the room&apos;s side panel.
        </div>
        <div className="ofc-setup-foot">
          {note && <span className="ofc-nav-hint">{note}</span>}
          <button type="button" className="ofc-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="ofc-btn is-main"
            disabled={busy || !name.trim()}
            onClick={make}
          >
            {busy ? "Opening…" : "Create and open"}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(body, document.body) : null;
}
