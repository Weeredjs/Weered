"use client";

// The calls a floor's guests have asked for (api routes/floorCalls.ts), for its
// owner and admins: in the room it was offered in (room/RoomCalls.tsx) and from
// the front desk.
import { useState } from "react";
import { ago } from "@/lib/officeNews";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export const TOPICS: [string, string][] = [
  ["life", "Life"],
  ["disability", "Disability"],
  ["critical", "Critical illness"],
  ["other", "Something else"],
];
const TOPIC = new Map(TOPICS);

export type Call = {
  id: string;
  name: string;
  reach: string;
  about: string[];
  at: string;
  doneAt?: string;
};
export type Calls = { offers: string[]; calls: Call[] };

const linkTo = (reach: string) =>
  reach.includes("@") ? `mailto:${reach}` : `tel:${reach.replace(/[^\d+]/g, "")}`;

export default function CallList({
  lobbyId,
  floorName,
  calls: c,
  onChange,
}: {
  lobbyId: string;
  floorName: string;
  calls: Calls;
  onChange: (c: Calls) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const act = async (id: string, method: "POST" | "DELETE", body?: object) => {
    if (busy) return;
    setBusy(true);
    setNote("");
    const j = await fetch(
      `${API}/floors/${encodeURIComponent(lobbyId)}/calls/${encodeURIComponent(id)}`,
      {
        method,
        credentials: "include",
        ...(body
          ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
          : {}),
      },
    )
      .then((r) => r.json())
      .catch(() => null);
    setBusy(false);
    if (j?.ok) onChange(j);
    else setNote("That didn't save. Try again.");
  };
  if (!c.calls.length) return <p>Nobody has asked {floorName} for a call yet.</p>;
  return (
    <>
      <style>{CSS}</style>
      <ul className="cl">
        {c.calls.map((x) => (
          <li key={x.id} className={x.doneAt ? "is-done" : ""}>
            <div>
              <b>{x.name}</b>
              <a href={linkTo(x.reach)}>{x.reach}</a>
              <small>
                {x.about.map((t) => TOPIC.get(t) || t).join(", ")} · {ago(x.at)}
              </small>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(x.id, "POST", { done: !x.doneAt })}
            >
              {x.doneAt ? "Not yet" : "Called"}
            </button>
            <button
              type="button"
              aria-label={`Take ${x.name} off the list`}
              title="Take them off for good"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Take ${x.name} off the list? Their details are deleted.`))
                  void act(x.id, "DELETE");
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {note && <p role="alert">{note}</p>}
    </>
  );
}

const CSS = `
html[data-pro-host] .cl{list-style:none!important;margin:6px 0 0!important;padding:0!important;display:flex;flex-direction:column;gap:6px}
html[data-pro-host] .cl li{display:flex!important;align-items:center;gap:8px;margin:0!important;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
.cl li > div{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.cl b{font-size:13.5px;color:#fff}
.cl a{font-size:13px;color:#F6C36A;overflow-wrap:anywhere}
.cl small{font-size:11.5px;color:rgba(170,186,206,.9)}
.cl li.is-done > div{opacity:.55}
.cl button{appearance:none;cursor:pointer;min-height:30px;padding:0 10px;border-radius:7px;font:inherit;font-size:12px;font-weight:700;color:#EEF3F9;background:transparent;border:1px solid rgba(255,255,255,.2)}
.cl button:disabled{opacity:.55}
`;
