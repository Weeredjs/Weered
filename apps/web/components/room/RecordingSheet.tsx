"use client";

// The finished recording, offered to save, share or write out. It sits above
// the pages (components/RootFrame.tsx), so walking out of the room while it ran,
// or before it was saved, doesn't lose it: the room page held the only copy
// (hardening 2026-12-22). Nothing is uploaded.
import React, { useEffect, useRef, useState } from "react";
import { useBoxFocus, useEscape } from "@/lib/a11y";
import { holdRecording, type HeldRecording } from "@/lib/recordingHold";
import { recordingName } from "@/lib/roomRecorder";
import { transcribe, transcriptText, type Progress } from "@/lib/transcribe";
import { RECORDING_CSS, clock } from "./recordingLook";

function size(bytes: number): string {
  return bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : bytes >= 1e6
      ? `${Math.round(bytes / 1e6)} MB`
      : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

export default function RecordingSheet({ result }: { result: HeldRecording }) {
  const roomName = result.roomName;
  const setResult = holdRecording;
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
  const box = useRef<HTMLDivElement>(null);
  useBoxFocus(box, true);
  // Escape only once it's saved: this is the only copy.
  useEscape(saved, () => setResult(null));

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

  // Leaving the site with it not yet saved: say so.
  useEffect(() => {
    if (saved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);

  const fileName = recordingName(roomName, result.startedAt, result.ext);
  const fileObj = new File([result.file], fileName, { type: result.file.type });
  const canShare =
    typeof navigator !== "undefined" && !!(navigator as any).canShare?.({ files: [fileObj] });

  return (
    <>
      <style>{RECORDING_CSS}</style>
      <div className="rec-scrim">
        <div
          ref={box}
          tabIndex={-1}
          className="rec-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Your recording"
        >
          <b className="rec-h">Your recording</b>
          <p className="rec-p">
            {clock(result.durationMs)} · {result.kind === "video" ? "voices and screen" : "voices"}{" "}
            · {size(result.file.size)}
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
                <div className="rec-row">
                  <button type="button" className="rec-go" onClick={() => void makeTranscript()}>
                    Make a transcript
                  </button>
                </div>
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
    </>
  );
}
