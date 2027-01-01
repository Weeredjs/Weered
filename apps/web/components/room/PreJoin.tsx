"use client";

// Before you go in (Reply All). Everyone coming into a room picks microphone
// and camera, each on or off, then joins its call. Joining is the consent to
// take part, so everyone in sees and hears everyone who is on; being on camera
// or mic is each person's own choice.
//
// Someone knocking picks while they wait; the call starts the moment they're
// let in, the second time too if the first answer was "not now" (2027-01-01).
// The pick is kept on this device for next time.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useVoice } from "../VoiceContext";
import { useWeered } from "../WeeredProvider";
import { goBack } from "./RoomDenied";
import { callRoomId } from "@/lib/callStaysHere";
import { doorPhase, type DoorPhase } from "@/lib/doorPhase";
import { mediaHelp } from "@/lib/mediaHelp";

const KEY = "weered:prejoin";
type Pick = { mic: boolean; cam: boolean };
function readPick(): Pick {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "null");
    if (j && typeof j === "object") return { mic: j.mic !== false, cam: j.cam === true };
  } catch {}
  return { mic: true, cam: false };
}

type Props = { roomId: string; roomName: string; joinStatus: string };

export default function PreJoin({ roomId, roomName, joinStatus }: Props) {
  const voice = useVoice();
  const w: any = useWeered();
  const [pick, setPick] = useState<Pick>({ mic: true, cam: false });
  const [phase, setPhase] = useState<DoorPhase>("ask");
  const picked = useRef(false);
  const [camNote, setCamNote] = useState("");
  const [soundOff, setSoundOff] = useState(false);
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const act = useRef(voice);
  act.current = voice;

  useEffect(() => setPick(readPick()), []);

  const here =
    callRoomId(voice.activeRoomId) === callRoomId(roomId) &&
    (voice.connState === "connected" || voice.connState === "connecting");
  // Already in this room's call (came back to its page): nothing to ask.
  useEffect(() => {
    if (here) setPhase("done");
  }, [here]);
  useEffect(() => setPhase((p) => doorPhase(p, joinStatus, picked.current)), [joinStatus]);

  const stopPreview = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  // The camera's own picture while it's on, so they see what others will.
  useEffect(() => {
    if (phase !== "ask" || !pick.cam) return stopPreview();
    let off = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "user" } })
      .then((s) => {
        if (off) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        setCamNote("");
        if (preview.current) preview.current.srcObject = s;
      })
      .catch((e) => {
        setCamNote(
          `${mediaHelp("cam", String(e?.name || ""), String(e?.message || ""))} You can join without it.`,
        );
        setPick((p) => ({ ...p, cam: false }));
      });
    return () => {
      off = true;
      stopPreview();
    };
  }, [pick.cam, phase]);

  const start = useCallback(
    async (p: Pick) => {
      const v = act.current;
      await v.connect(roomId, { mic: p.mic });
      if (p.cam) await act.current.toggleCamera();
      // A phone may hold the sound until it's tapped (the pick was a while ago).
      const room = act.current.getRoom();
      if (room && !room.canPlaybackAudio) setSoundOff(true);
    },
    [roomId],
  );

  const join = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(pick));
    } catch {}
    picked.current = true;
    stopPreview();
    if (joinStatus === "joined") {
      setPhase("done");
      void start(pick);
    } else setPhase("waiting");
  };

  // Let in after picking: the call starts now.
  useEffect(() => {
    if (phase === "waiting" && joinStatus === "joined") {
      setPhase("done");
      void start(pick);
    }
  }, [phase, joinStatus, pick, start]);

  if (soundOff)
    return (
      <>
        <style>{PREJOIN_CSS}</style>
        <button
          type="button"
          className="weered-prejoin-sound"
          onClick={() => {
            void act.current.getRoom()?.startAudio();
            setSoundOff(false);
          }}
        >
          Tap to hear the room
        </button>
      </>
    );
  if (phase !== "ask" || here) return null;

  const knocking = joinStatus !== "joined";
  // Whoever runs the room, still choosing: who's at the door behind this card.
  const door: { name?: string }[] = knocking ? [] : (w?.admin?.knocks ?? []);
  // Someone still at the door hasn't been told the room's name: never its id.
  const named = roomName && roomName !== roomId && !/^my-[0-9a-f]{12}$/.test(roomName);
  const title = named ? roomName : /^my-[0-9a-f]{12}$/.test(roomId) ? "The office" : "This room";
  return (
    <div className="weered-prejoin" role="dialog" aria-modal="true" aria-label="Before you go in">
      <style>{PREJOIN_CSS}</style>
      <div className="weered-prejoin-card">
        <p className="weered-prejoin-kicker">{knocking ? "While you wait" : "Before you go in"}</p>
        <h2>{title}</h2>
        {door.length > 0 && (
          <p className="weered-prejoin-note" role="status">
            {door.length === 1
              ? `${door[0].name || "Someone"} is at the door.`
              : `${door.length} people are at the door.`}{" "}
            Join, then let them in.
          </p>
        )}
        <div className="weered-prejoin-view">
          {pick.cam ? <video ref={preview} autoPlay playsInline muted /> : <span>Camera off</span>}
        </div>
        {camNote && <p className="weered-prejoin-note">{camNote}</p>}
        <div className="weered-prejoin-picks">
          <button
            type="button"
            aria-pressed={pick.mic}
            className={pick.mic ? "is-on" : ""}
            onClick={() => setPick((p) => ({ ...p, mic: !p.mic }))}
          >
            {pick.mic ? "🎙 Microphone on" : "🔇 Microphone off"}
          </button>
          <button
            type="button"
            aria-pressed={pick.cam}
            className={pick.cam ? "is-on" : ""}
            onClick={() => setPick((p) => ({ ...p, cam: !p.cam }))}
          >
            {pick.cam ? "📷 Camera on" : "📷 Camera off"}
          </button>
        </div>
        <button type="button" className="weered-prejoin-go" onClick={join}>
          {knocking ? "Ready" : "Join now"}
        </button>
        <button
          type="button"
          className="weered-prejoin-back"
          onClick={() => {
            stopPreview();
            goBack();
          }}
        >
          Leave
        </button>
        <p className="weered-prejoin-fine">
          {knocking
            ? "You'll be in the call as soon as they let you in. Everyone in it sees and hears whoever's on."
            : "You'll see and hear everyone who's on. Change either any time in the room."}
        </p>
      </div>
    </div>
  );
}

export const PREJOIN_CSS = `
.weered-prejoin{position:fixed;inset:0;z-index:9990;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(4,10,20,.62);backdrop-filter:blur(6px)}
.weered-prejoin-card{width:min(420px,100%);max-height:calc(100dvh - 32px);overflow:auto;display:flex;flex-direction:column;gap:12px;padding:20px;border-radius:14px;background:#0d1b30;border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.5);color:#e9eef5}
.weered-prejoin-kicker{margin:0;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#EF9F27}
.weered-prejoin-card h2{margin:0;font-size:20px;line-height:1.2}
.weered-prejoin-view{aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#06101f;display:flex;align-items:center;justify-content:center;font-size:13px;color:rgba(233,238,245,.5)}
.weered-prejoin-view video{width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}
.weered-prejoin-note{margin:0;font-size:12.5px;color:#F6C36A}
.weered-prejoin-picks{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.weered-prejoin-picks button{min-height:44px;padding:0 10px;border-radius:9px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:rgba(233,238,245,.8);font-size:13.5px;font-weight:700;cursor:pointer}
.weered-prejoin-picks button.is-on{border-color:rgba(34,197,94,.55);background:rgba(34,197,94,.14);color:#bbf7d0}
.weered-prejoin-go{min-height:46px;border:none;border-radius:10px;background:#EF9F27;color:#14121F;font-size:15px;font-weight:800;cursor:pointer}
.weered-prejoin-back{min-height:36px;border:none;background:none;color:rgba(233,238,245,.6);font-size:13px;font-weight:600;cursor:pointer;text-decoration:underline}
.weered-prejoin-fine{margin:0;font-size:12px;line-height:1.4;color:rgba(233,238,245,.55)}
.weered-prejoin-sound{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9990;min-height:44px;padding:0 18px;border:none;border-radius:999px;background:#EF9F27;color:#14121F;font-size:14px;font-weight:800;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.4)}
`;
