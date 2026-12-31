"use client";

// My office's settings (lib/myOffice.ts): the status on your name, the door,
// and where the office sits. Used under the menu's "My office" row and on the
// office's own bar in the room.
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useWeered } from "../WeeredProvider";
import { loadSpots, saveMySpots } from "./FavouriteSpots";
import {
  DOOR_LABEL,
  MODE_LABEL,
  setMyOffice,
  type Door,
  type MyOffice,
  type StatusMode,
} from "@/lib/myOffice";

const MODES: StatusMode[] = ["auto", "available", "busy", "away"];
const DOORS: Door[] = ["open", "knock", "dnd"];

export default function OfficeSettings({
  office,
  here,
  compact = false,
}: {
  office: MyOffice;
  /** The floor the member is on now, which they may pin the office to. */
  here: string;
  compact?: boolean;
}) {
  const [text, setText] = useState(office.text);
  const [note, setNote] = useState("");
  useEffect(() => setText(office.text), [office.text]);

  const save = async (patch: Parameters<typeof setMyOffice>[0]) => {
    setNote("");
    try {
      await setMyOffice(patch);
    } catch (e: any) {
      setNote(String(e?.message || "That didn't save."));
    }
  };

  const canPinHere = !!here && !(office.pinned && office.lobbyId === here);

  // Favourite spots: up to three rooms, on their card.
  const w = useWeered() as any;
  const me = w?.me?.id ? String(w.me.id) : "";
  const path = usePathname() || "";
  const roomHere = (path.match(/^\/room\/([A-Za-z0-9_-]{1,64})$/) || [])[1] || "";
  const [spots, setSpots] = useState<{ roomId: string; name: string }[]>([]);
  useEffect(() => {
    if (me) void loadSpots(me).then(setSpots);
  }, [me]);
  const setSpotIds = async (ids: string[]) => {
    const got = await saveMySpots(ids);
    if (got) setSpots(got);
    else setNote("That spot can't be added (private rooms can't).");
    if (got && roomHere && ids.includes(roomHere) && !got.some((g) => g.roomId === roomHere))
      setNote("That room can't be a favourite spot.");
  };

  return (
    <div className={"ofc-nav-form ofc-office-set" + (compact ? " is-compact" : "")}>
      <div className="ofc-field-label">Status</div>
      <div className="ofc-seg" role="group" aria-label="Status">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            className={"ofc-seg-btn" + (office.mode === m ? " is-on" : "")}
            aria-pressed={office.mode === m}
            onClick={() => save({ mode: m })}
          >
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      <form
        style={{ display: "flex", gap: 6, marginTop: 6 }}
        onSubmit={(e) => {
          e.preventDefault();
          void save({ text });
        }}
      >
        <input
          className="ofc-text"
          style={{ flex: 1, minWidth: 0 }}
          value={text}
          maxLength={40}
          placeholder="Your own words: Back at 2"
          aria-label="Your own status words"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== office.text && void save({ text })}
        />
      </form>
      <div className="ofc-nav-hint" style={{ marginTop: 3 }}>
        Automatic turns Occupied when someone is in with you.
      </div>

      <div className="ofc-field-label" style={{ marginTop: 9 }}>
        Door
      </div>
      <div className="ofc-seg" role="group" aria-label="Door">
        {DOORS.map((d) => (
          <button
            key={d}
            type="button"
            className={"ofc-seg-btn" + (office.door === d ? " is-on" : "")}
            aria-pressed={office.door === d}
            onClick={() => save({ door: d })}
          >
            {DOOR_LABEL[d]}
          </button>
        ))}
      </div>

      <div className="ofc-field-label" style={{ marginTop: 9 }}>
        Where it sits
      </div>
      <div className="ofc-nav-hint" style={{ padding: "2px 0 4px" }}>
        {office.pinned
          ? `Pinned to ${office.floorName || "a floor"}: it shows in that floor's rooms.`
          : "Floating: on no floor's list. Reach it here or by its link."}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {canPinHere && (
          <button type="button" className="ofc-btn is-main" onClick={() => save({ pin: here })}>
            Pin to this floor
          </button>
        )}
        {office.pinned && (
          <button type="button" className="ofc-btn" onClick={() => save({ pin: "" })}>
            Float it
          </button>
        )}
      </div>
      <div className="ofc-field-label" style={{ marginTop: 9 }}>
        Favourite spots
      </div>
      <div className="ofc-nav-hint" style={{ padding: "2px 0 4px" }}>
        Up to three rooms, on your card for anyone to drop into.
      </div>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
        {spots.map((sp) => (
          <button
            key={sp.roomId}
            type="button"
            className="ofc-seg-btn is-on"
            onClick={() =>
              void setSpotIds(spots.filter((x) => x.roomId !== sp.roomId).map((x) => x.roomId))
            }
            aria-label={`Remove ${sp.name}`}
          >
            {sp.name} ✕
          </button>
        ))}
        {roomHere && spots.length < 3 && !spots.some((x) => x.roomId === roomHere) && (
          <button
            type="button"
            className="ofc-btn"
            onClick={() => void setSpotIds([...spots.map((x) => x.roomId), roomHere])}
          >
            + This room
          </button>
        )}
        {!roomHere && !spots.length && (
          <span className="ofc-nav-hint">Open a room you like and add it here.</span>
        )}
      </div>
      {note && (
        <div className="ofc-nav-hint" role="status" style={{ marginTop: 6 }}>
          {note}
        </div>
      )}
    </div>
  );
}
