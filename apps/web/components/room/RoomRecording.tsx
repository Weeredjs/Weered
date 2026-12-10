"use client";

// Recording a meeting on the host's own computer (James 2026-12-10, Reply
// All; lib/roomRecorder.ts, api sockets/roomRecording.ts). Everyone in the room
// sees who is recording for as long as it runs; anyone joining the call is
// asked first; the host gets the file to save or share when it stops. Nothing
// is uploaded. Only on Reply All's own hosts.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWeered } from "../WeeredProvider";
import { useVoice } from "../VoiceContext";
import { isProHost } from "@/lib/officeFloors";
import { weeredToast } from "@/lib/toast";
import {
  RoomRecorder,
  canRecordHere,
  recordingName,
  setRecAsker,
  setRecState,
  type RecState,
  type Recording,
} from "@/lib/roomRecorder";
import { transcribe, transcriptText, type Progress } from "@/lib/transcribe";

function send(msg: object) {
  try {
    window.dispatchEvent(new CustomEvent("weered:ws:send", { detail: msg }));
  } catch {}
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

function size(bytes: number): string {
  return bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : bytes >= 1e6
      ? `${Math.round(bytes / 1e6)} MB`
      : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

export default function RoomRecording({ roomId }: { roomId: string }) {
  const [pro, setPro] = useState(false);
  useEffect(() => setPro(isProHost()), []);
  const w = useWeered() as any;
  const voice = useVoice();
  const meId = w?.me?.id ? String(w.me.id) : "";
  const roomName = String(w?.metaByRoom?.[roomId]?.name || "Meeting");

  const [rec, setRec] = useState<RecState>({ roomId, on: false });
  const [canRecord, setCanRecord] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recorder, setRecorder] = useState<RoomRecorder | null>(null);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Recording | null>(null);
  const [saved, setSaved] = useState(false);
  const [href, setHref] = useState("");
  // The transcript, made here once the recording has stopped.
  const [tx, setTx] = useState<{
    stage: "idle" | "working" | "done" | "error";
    note: string;
    text: string;
  }>({
    stage: "idle",
    note: "",
    text: "",
  });
  const [txHref, setTxHref] = useState("");
  const [discarding, setDiscarding] = useState(false);
  const [asking, setAsking] = useState<{ s: RecState; done: (ok: boolean) => void } | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const confirmRef = useRef<((s: RecState) => void) | null>(null);
  const meRef = useRef(meId);
  meRef.current = meId;

  // What the room says: who is recording, and whether I may.
  useEffect(() => {
    if (!pro) return;
    const same = (rid: string) =>
      rid === roomId || rid === `room:${roomId}` || `room:${rid}` === roomId;
    const onState = (e: Event) => {
      const m = (e as CustomEvent).detail || {};
      if (!same(String(m.roomId || ""))) return;
      const next: RecState = { roomId, on: !!m.on, byId: m.byId, byName: m.byName, since: m.since };
      setRec((prev) => {
        if (next.on && !prev.on && next.byId !== meRef.current && m.canRecord === undefined)
          weeredToast(`${next.byName || "The host"} started recording this meeting.`);
        if (!next.on && prev.on && prev.byId !== meRef.current && m.canRecord === undefined)
          weeredToast("The recording has stopped.");
        return next;
      });
      setRecState(next);
      if (typeof m.canRecord === "boolean") setCanRecord(m.canRecord);
      confirmRef.current?.(next);
    };
    window.addEventListener("weered:rec:state", onState);
    send({ type: "rec:get", roomId });
    // Again shortly, in case joining the room landed after (the server also
    // tells anyone who walks in while it runs).
    const t = setTimeout(() => send({ type: "rec:get", roomId }), 1500);
    const t2 = setTimeout(() => send({ type: "rec:get", roomId }), 5000);
    return () => {
      window.removeEventListener("weered:rec:state", onState);
      clearTimeout(t);
      clearTimeout(t2);
      setRecState(null);
    };
  }, [pro, roomId]);

  // Joining the call while someone records: ask first (VoiceContext.connect).
  useEffect(() => {
    if (!pro) return;
    setRecAsker((s) =>
      s.byId === meRef.current
        ? Promise.resolve(true)
        : new Promise<boolean>((done) => setAsking({ s, done })),
    );
    return () => setRecAsker(null);
  }, [pro]);

  // The host's button sits in the call's own controls.
  const inCall = voice.connState === "connected" && voice.activeRoomId === roomId;
  useEffect(() => {
    if (!pro || !inCall) return setSlot(null);
    let n = 0;
    const find = () => {
      const el = document.querySelector<HTMLElement>('[data-room-slot="rec"]');
      if (el) setSlot(el);
      else if (n++ < 20) t = setTimeout(find, 500);
    };
    let t = setTimeout(find, 0);
    return () => clearTimeout(t);
  }, [pro, inCall]);

  // A new recording starts with no transcript.
  useEffect(() => setTx({ stage: "idle", note: "", text: "" }), [result]);
  useEffect(() => {
    if (!tx.text) return setTxHref("");
    const u = URL.createObjectURL(new Blob([tx.text], { type: "text/plain;charset=utf-8" }));
    setTxHref(u);
    return () => URL.revokeObjectURL(u);
  }, [tx.text]);

  const makeTranscript = async () => {
    if (!result) return;
    const say = (p: Progress) =>
      setTx((t) => ({
        ...t,
        note:
          p.stage === "model"
            ? `Getting the speech model ready, once on this computer (${Math.round((p.loaded / Math.max(1, p.total)) * 100)}%)`
            : p.stage === "listening"
              ? `Listening: ${p.done} of ${p.of}`
              : "Writing it out",
      }));
    setTx({ stage: "working", note: "Starting", text: "" });
    try {
      const lines = await transcribe(result.voices, say);
      const title = recordingName(roomName, result.startedAt, "txt").replace(/\.txt$/, "");
      setTx({
        stage: "done",
        note: lines.length ? "" : "No speech was heard in this recording.",
        text: transcriptText(title, result.startedAt, lines),
      });
    } catch {
      setTx({
        stage: "error",
        note: "The transcript couldn't be made on this computer.",
        text: "",
      });
    }
  };

  // One address for the finished file, let go when it's done with.
  useEffect(() => {
    if (!result) return setHref("");
    const u = URL.createObjectURL(result.file);
    setHref(u);
    return () => URL.revokeObjectURL(u);
  }, [result]);

  // The clock while recording.
  useEffect(() => {
    if (!recorder) return;
    const i = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [recorder]);

  // Leaving with a recording running, or one not yet saved: say so.
  useEffect(() => {
    if (!recorder && !(result && !saved)) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [recorder, result, saved]);

  const stop = useCallback(async () => {
    const r = recorder;
    if (!r) return;
    setRecorder(null);
    send({ type: "rec:stop", roomId });
    setBusy(true);
    try {
      const out = await r.stop();
      setSaved(false);
      setDiscarding(false);
      setResult(out);
    } catch {
      weeredToast.error("The recording couldn't be finished.");
    } finally {
      setBusy(false);
    }
  }, [recorder, roomId]);

  const start = async (screen: boolean) => {
    setChoosing(false);
    const room = voice.getRoom();
    if (!room) return weeredToast("Join the call first.");
    const r = new RoomRecorder(room);
    setBusy(true);
    try {
      // In the click itself, so the browser lets the screen picker open.
      await r.start(screen);
    } catch {
      setBusy(false);
      try {
        await r.stop();
      } catch {}
      return; // the host closed the screen picker
    }
    // Recording only once the room has been told: wait for the room to say so.
    const told = await new Promise<boolean>((res) => {
      const timer = setTimeout(() => {
        confirmRef.current = null;
        res(false);
      }, 4000);
      confirmRef.current = (s) => {
        if (s.on && s.byId === meRef.current) {
          clearTimeout(timer);
          confirmRef.current = null;
          res(true);
        }
      };
      send({ type: "rec:start", roomId });
    });
    setBusy(false);
    if (!told) {
      await r.stop().catch(() => null);
      return weeredToast.error("Recording didn't start: the room couldn't be told. Try again.");
    }
    r.onEnded = () => window.dispatchEvent(new CustomEvent("weered:rec:ended"));
    setRecorder(r);
  };

  // The call or the shared screen ended under the recording: finish it.
  useEffect(() => {
    const end = () => void stop();
    window.addEventListener("weered:rec:ended", end);
    return () => window.removeEventListener("weered:rec:ended", end);
  }, [stop]);

  if (!pro) return null;
  void tick;
  const mine = !!recorder;
  const fileName = result ? recordingName(roomName, result.startedAt, result.ext) : "";
  const fileObj = result ? new File([result.file], fileName, { type: result.file.type }) : null;
  const canShare =
    !!fileObj &&
    typeof navigator !== "undefined" &&
    !!(navigator as any).canShare?.({ files: [fileObj] });

  const button =
    slot && (canRecord || mine) && canRecordHere()
      ? createPortal(
          mine ? (
            <button
              type="button"
              className="rec-btn is-on"
              onClick={() => void stop()}
              title="Stop recording"
            >
              <span className="rec-dot" data-keep-shape aria-hidden /> Stop ·{" "}
              {clock(recorder!.elapsed())}
            </button>
          ) : (
            <button
              type="button"
              className="rec-btn"
              disabled={busy || (rec.on && rec.byId !== meId)}
              title={rec.on ? `${rec.byName} is recording` : "Record this meeting on this computer"}
              onClick={() => setChoosing(true)}
            >
              <span className="rec-dot" data-keep-shape aria-hidden /> Record
            </button>
          ),
          slot,
        )
      : null;

  return (
    <>
      <style>{CSS}</style>
      {button}

      {rec.on && (
        <div className="rec-banner" role="status" aria-live="polite">
          <span className="rec-dot" data-keep-shape aria-hidden />
          <b>Recording</b>
          <span className="rec-by">
            {mine
              ? `on this computer · ${clock(recorder!.elapsed())}`
              : `${rec.byName || "The host"} is recording this meeting on their computer.`}
          </span>
          {mine && (
            <button type="button" className="rec-stop" onClick={() => void stop()}>
              Stop
            </button>
          )}
        </div>
      )}

      {choosing && (
        <div className="rec-scrim" onClick={() => setChoosing(false)}>
          <div
            className="rec-sheet"
            role="dialog"
            aria-label="Record this meeting"
            onClick={(e) => e.stopPropagation()}
          >
            <b className="rec-h">Record this meeting</b>
            <p className="rec-p">
              It&apos;s recorded on this computer and saved here when you stop. Nothing is uploaded.
              Everyone in the room is shown that you&apos;re recording, and anyone who joins the
              call is asked first.
            </p>
            <div className="rec-row">
              <button type="button" className="rec-go" onClick={() => void start(false)}>
                Voices only
              </button>
              <button type="button" className="rec-go" onClick={() => void start(true)}>
                Voices and a screen
              </button>
            </div>
            <p className="rec-small">
              &quot;Voices and a screen&quot; asks which screen or tab to record. Pick this tab to
              keep the room&apos;s video and anything shared in it.
            </p>
            <button type="button" className="rec-link" onClick={() => setChoosing(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {asking && (
        <div className="rec-scrim">
          <div className="rec-sheet" role="dialog" aria-label="This meeting is being recorded">
            <b className="rec-h">
              <span className="rec-dot" data-keep-shape aria-hidden /> This meeting is being
              recorded
            </b>
            <p className="rec-p">
              {asking.s.byName || "The host"} is recording this meeting on their computer. Your
              voice, and your camera if you turn it on, will be in the recording.
            </p>
            <div className="rec-row">
              <button
                type="button"
                className="rec-go"
                onClick={() => {
                  asking.done(true);
                  setAsking(null);
                }}
              >
                Join
              </button>
              <button
                type="button"
                className="rec-go is-quiet"
                onClick={() => {
                  asking.done(false);
                  setAsking(null);
                }}
              >
                Not now
              </button>
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="rec-scrim">
          <div className="rec-sheet" role="dialog" aria-label="Your recording">
            <b className="rec-h">Your recording</b>
            <p className="rec-p">
              {clock(result.durationMs)} ·{" "}
              {result.kind === "video" ? "voices and screen" : "voices"} · {size(result.file.size)}
              <br />
              <span className="rec-name">{fileName}</span>
            </p>
            <div className="rec-row">
              <a
                className="rec-go"
                href={href || undefined}
                download={fileName}
                onClick={() => setSaved(true)}
              >
                Save to this computer
              </a>
              {canShare && (
                <button
                  type="button"
                  className="rec-go"
                  onClick={async () => {
                    try {
                      await (navigator as any).share({ files: [fileObj], title: fileName });
                      setSaved(true);
                    } catch {}
                  }}
                >
                  Share…
                </button>
              )}
            </div>
            {result.voices.length > 0 && (
              <div className="rec-tx">
                {tx.stage === "idle" && (
                  <button type="button" className="rec-go" onClick={() => void makeTranscript()}>
                    Make a transcript
                  </button>
                )}
                {tx.stage === "working" && (
                  <p className="rec-small" role="status" aria-live="polite">
                    {tx.note}… Keep this tab open. Nothing leaves this computer.
                  </p>
                )}
                {tx.stage === "error" && <p className="rec-small">{tx.note}</p>}
                {tx.stage === "done" && (
                  <>
                    {tx.note ? (
                      <p className="rec-small">{tx.note}</p>
                    ) : (
                      <pre className="rec-pre">{tx.text.split("\n").slice(4, 9).join("\n")}</pre>
                    )}
                    {!tx.note && (
                      <div className="rec-row">
                        <a
                          className="rec-go"
                          href={txHref || undefined}
                          download={recordingName(roomName, result.startedAt, "txt")}
                        >
                          Save the transcript
                        </a>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            <p className="rec-small">
              It&apos;s yours to keep or share. Tell the people in it where it&apos;s going, and
              delete it when you no longer need it.
            </p>
            <div className="rec-row">
              {saved ? (
                <button type="button" className="rec-link" onClick={() => setResult(null)}>
                  Done
                </button>
              ) : discarding ? (
                <>
                  <span className="rec-small">Discard it? It can&apos;t be got back.</span>
                  <button type="button" className="rec-link is-red" onClick={() => setResult(null)}>
                    Discard
                  </button>
                  <button type="button" className="rec-link" onClick={() => setDiscarding(false)}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" className="rec-link" onClick={() => setDiscarding(true)}>
                  Discard
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const CSS = `
.rec-dot{display:inline-block;width:8px;height:8px;border-radius:50%!important;background:#ef4444;box-shadow:0 0 0 0 rgba(239,68,68,.6);animation:recPulse 1.6s infinite;flex-shrink:0}
@keyframes recPulse{0%{box-shadow:0 0 0 0 rgba(239,68,68,.55)}70%{box-shadow:0 0 0 7px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}
@media (prefers-reduced-motion:reduce){.rec-dot{animation:none}}
.rec-btn{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border:1px solid rgba(239,68,68,.45);background:rgba(239,68,68,.08);color:#fecaca;font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}
.rec-btn:hover{background:rgba(239,68,68,.16)}
.rec-btn:disabled{opacity:.45;cursor:not-allowed}
.rec-btn.is-on{background:rgba(239,68,68,.2);color:#fff;border-color:#ef4444;font-variant-numeric:tabular-nums}
.rec-banner{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:65;display:flex;align-items:center;gap:8px;padding:6px 8px 6px 12px;
  background:rgba(40,8,12,.94);border:1px solid rgba(239,68,68,.55);color:#fde2e2;font-size:12.5px;box-shadow:0 8px 24px rgba(0,0,0,.4);max-width:calc(100vw - 24px)}
.rec-banner b{color:#fff;letter-spacing:.04em}
.rec-by{opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.rec-stop{padding:3px 10px;border:1px solid rgba(255,255,255,.3);background:transparent;color:#fff;font:inherit;font-size:11.5px;font-weight:700;cursor:pointer}
.rec-stop:hover{background:rgba(255,255,255,.1)}
@media (max-width:700px){
  .weered-center-body>.rec-banner{position:static;transform:none;order:-2;margin:8px 10px 0;max-width:none;flex-wrap:wrap}
  .rec-by{white-space:normal}
}
.rec-scrim{position:fixed;inset:0;z-index:9100;display:flex;align-items:center;justify-content:center;background:rgba(3,10,22,.62);padding:16px}
.rec-sheet{width:min(440px,100%);display:flex;flex-direction:column;gap:10px;padding:18px;background:#0C1A30;border:1px solid rgba(255,255,255,.12);color:#EEF3F9;box-shadow:0 24px 60px rgba(0,0,0,.5)}
.rec-h{display:flex;align-items:center;gap:8px;font-size:16px}
.rec-p{margin:0;font-size:13.5px;line-height:1.5;color:rgba(238,243,249,.86)}
.rec-name{font-size:12px;color:rgba(163,180,202,.9);word-break:break-all}
.rec-small{margin:0;font-size:11.5px;line-height:1.45;color:rgba(163,180,202,.85)}
.rec-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.rec-go{display:inline-flex;align-items:center;justify-content:center;flex:1 1 150px;min-height:38px;padding:8px 12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);
  color:#EEF3F9;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;text-decoration:none}
.rec-go:hover{border-color:rgba(239,159,39,.7);background:rgba(239,159,39,.1)}
.rec-go.is-quiet{color:rgba(238,243,249,.75)}
.rec-link{align-self:flex-start;padding:4px 0;border:0;background:none;color:rgba(163,180,202,.95);font:inherit;font-size:12.5px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.rec-link.is-red{color:#fca5a5}
.rec-tx{display:flex;flex-direction:column;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08)}
.rec-pre{margin:0;max-height:120px;overflow:auto;padding:8px 10px;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.08);
  font:12px/1.45 ui-monospace,Consolas,monospace;color:rgba(238,243,249,.85);white-space:pre-wrap}
`;
