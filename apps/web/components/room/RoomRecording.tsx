"use client";

// Recording a meeting on the host's own computer (Reply All;
// lib/roomRecorder.ts, api sockets/roomRecording.ts). Everyone in the room sees
// who is recording for as long as it runs; anyone joining the call is asked
// first; the host gets the file to save or share when it stops. Nothing is
// uploaded. Only on Reply All's own hosts.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWeered } from "../WeeredProvider";
import { useVoice } from "../VoiceContext";
import { isProHost } from "@/lib/officeFloors";
import { onVeil, useBoxFocus, useEscape } from "@/lib/a11y";
import { weeredToast } from "@/lib/toast";
import {
  RoomRecorder,
  canRecordHere,
  setRecAsker,
  setRecState,
  type RecState,
} from "@/lib/roomRecorder";
import { holdRecording, recordingRuns } from "@/lib/recordingHold";
import { RECORDING_CSS, clock } from "./recordingLook";

function send(msg: object) {
  try {
    window.dispatchEvent(new CustomEvent("weered:ws:send", { detail: msg }));
  } catch {}
}

export default function RoomRecording({ roomId }: { roomId: string }) {
  const [pro, setPro] = useState(false);
  useEffect(() => setPro(isProHost()), []);
  const w = useWeered() as any;
  const voice = useVoice();
  const meId = w?.me?.id ? String(w.me.id) : "";
  const roomName = String(w?.metaByRoom?.[roomId]?.name || "Meeting");

  const [rec, setRec] = useState<RecState>({ roomId, on: false });
  const recRef = useRef(rec);
  const [canRecord, setCanRecord] = useState(false);
  const [choosing, setChoosing] = useState(false);
  useEscape(choosing, () => setChoosing(false));
  const [busy, setBusy] = useState(false);
  const [recorder, setRecorder] = useState<RoomRecorder | null>(null);
  const [tick, setTick] = useState(0);
  const [asking, setAsking] = useState<{ s: RecState; done: (ok: boolean) => void } | null>(null);
  const answer = (ok: boolean) => {
    asking?.done(ok);
    setAsking(null);
  };
  useEscape(!!asking, () => answer(false));
  const chooseBox = useRef<HTMLDivElement>(null);
  useBoxFocus(chooseBox, choosing);
  const askBox = useRef<HTMLDivElement>(null);
  useBoxFocus(askBox, !!asking);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const confirmRef = useRef<((s: RecState) => void) | null>(null);
  const meRef = useRef(meId);
  meRef.current = meId;
  const nameRef = useRef(roomName);
  nameRef.current = roomName;
  const recorderRef = useRef<RoomRecorder | null>(null);

  // What the room says: who is recording, and whether I may.
  useEffect(() => {
    if (!pro) return;
    const same = (rid: string) =>
      rid === roomId || rid === `room:${roomId}` || `room:${rid}` === roomId;
    const onState = (e: Event) => {
      const m = (e as CustomEvent).detail || {};
      if (!same(String(m.roomId || ""))) return;
      const next: RecState = { roomId, on: !!m.on, byId: m.byId, byName: m.byName, since: m.since };
      const prev = recRef.current;
      recRef.current = next;
      if (next.on && !prev.on && next.byId !== meRef.current && m.canRecord === undefined)
        weeredToast(`${next.byName || "The host"} started recording this meeting.`);
      if (!next.on && prev.on && prev.byId !== meRef.current && m.canRecord === undefined)
        weeredToast("The recording has stopped.");
      setRec(next);
      setRecState(next);
      if (typeof m.canRecord === "boolean") setCanRecord(m.canRecord);
      // Another host stopped it for the room: it stops on this computer too.
      if (!next.on && m.ended && recorderRef.current)
        window.dispatchEvent(new CustomEvent("weered:rec:ended"));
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
    setRecAsker(
      (s) =>
        s.byId === meRef.current
          ? Promise.resolve(true)
          : new Promise<boolean>((done) => setAsking({ s, done })),
      () => send({ type: "rec:get", roomId }),
    );
    return () => setRecAsker(null);
  }, [pro, roomId]);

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

  // The clock while recording.
  useEffect(() => {
    if (!recorder) return;
    const i = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [recorder]);

  // Closing the page with a recording running: say so.
  useEffect(() => {
    recordingRuns(!!recorder);
    if (!recorder) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      recordingRuns(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [recorder]);

  // Still running, said every few seconds: after a dropped connection or a
  // restart of the server the room had been told it stopped, and people who
  // joined then weren't asked (hardening 2026-12-22).
  useEffect(() => {
    if (!recorder) return;
    const i = setInterval(
      () => send({ type: "rec:start", roomId, again: true, ranMs: Math.round(recorder.elapsed()) }),
      8000,
    );
    return () => clearInterval(i);
  }, [recorder, roomId]);

  const stop = useCallback(async () => {
    const r = recorderRef.current;
    if (!r) return;
    recorderRef.current = null;
    setRecorder(null);
    send({ type: "rec:stop", roomId });
    setBusy(true);
    try {
      holdRecording({ ...(await r.stop()), roomName: nameRef.current });
    } catch {
      weeredToast.error("The recording couldn't be finished.");
    } finally {
      setBusy(false);
    }
  }, [roomId]);

  // Leaving the room for another page ends the recording there, and the file is
  // kept: components/room/RecordingSheet.tsx offers it wherever they went. It
  // used to be lost with this page (hardening 2026-12-22).
  useEffect(() => () => void stop(), [stop]);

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
    recorderRef.current = r;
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
  const button =
    slot && (canRecord || mine) && canRecordHere()
      ? createPortal(
          mine ? (
            <button
              type="button"
              className="rec-btn is-on"
              onClick={() => void stop()}
              title="Stop recording"
              aria-label="Stop recording"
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
      <style>{RECORDING_CSS}</style>
      {button}

      {rec.on && (
        <div className="rec-banner">
          <span className="rec-dot" data-keep-shape aria-hidden />
          {/* Said aloud once: the clock beside it changes every second. */}
          <span className="rec-by" role="status">
            <b>Recording</b>{" "}
            {mine
              ? "on this computer"
              : `${rec.byName || "The host"} is recording this meeting on their computer.`}
          </span>
          {mine && <span aria-hidden>{clock(recorder!.elapsed())}</span>}
          {(mine || canRecord) && (
            <button
              type="button"
              className="rec-stop"
              onClick={() => (mine ? void stop() : send({ type: "rec:stop", roomId }))}
            >
              Stop
            </button>
          )}
        </div>
      )}

      {choosing && (
        <div className="rec-scrim" role="presentation" onClick={onVeil(() => setChoosing(false))}>
          <div
            ref={chooseBox}
            tabIndex={-1}
            className="rec-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Record this meeting"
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
          <div
            ref={askBox}
            tabIndex={-1}
            className="rec-sheet"
            role="alertdialog"
            aria-modal="true"
            aria-label="This meeting is being recorded"
            aria-describedby="rec-ask"
          >
            <b className="rec-h">
              <span className="rec-dot" data-keep-shape aria-hidden /> This meeting is being
              recorded
            </b>
            <p className="rec-p" id="rec-ask">
              {asking.s.byName || "The host"} is recording this meeting on their computer. Your
              voice, and your camera if you turn it on, will be in the recording.
            </p>
            <div className="rec-row">
              <button type="button" className="rec-go" onClick={() => answer(true)}>
                Join
              </button>
              <button type="button" className="rec-go is-quiet" onClick={() => answer(false)}>
                Not now
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
