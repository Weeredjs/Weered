"use client";

// A transcript of a recorded meeting, made on the host's own computer (James
// 2026-12-10, Reply All). Each person's voice was recorded on its own
// (lib/roomRecorder.ts), so the transcript can say who spoke. Only the
// stretches where someone is talking go to the speech model (public/asr/
// worker.js, Whisper base, English); the audio never leaves this computer.
import type { Voice } from "./roomRecorder";

const RATE = 16_000;

export type Line = { at: number; name: string; text: string };
export type Progress =
  | { stage: "model"; loaded: number; total: number }
  | { stage: "listening"; done: number; of: number }
  | { stage: "writing" };

/** A voice's audio as 16 kHz mono samples, the way the model hears. */
async function samples(blob: Blob): Promise<Float32Array> {
  const buf = await blob.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(buf);
    const length = Math.max(1, Math.ceil(audio.duration * RATE));
    const off = new OfflineAudioContext(1, length, RATE);
    const src = off.createBufferSource();
    src.buffer = audio;
    src.connect(off.destination);
    src.start();
    const out = await off.startRendering();
    return out.getChannelData(0);
  } finally {
    void ctx.close().catch(() => {});
  }
}

/** Where someone is talking, in seconds: louder than the room's own quiet,
 *  joined across short pauses, a little padding either side, and nothing
 *  longer than the model takes at once. */
export function speechSpans(x: Float32Array, rate = RATE): [number, number][] {
  const frame = Math.round(rate * 0.03);
  const n = Math.floor(x.length / frame);
  if (!n) return [];
  const rms = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let e = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) e += x[i] * x[i];
    rms[f] = Math.sqrt(e / frame);
  }
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const floor = sorted[Math.floor(n * 0.2)] || 0;
  const on = Math.max(0.008, floor * 3);
  const spans: [number, number][] = [];
  let start = -1;
  let quiet = 0;
  const gap = Math.round(0.6 / 0.03);
  for (let f = 0; f < n; f++) {
    if (rms[f] >= on) {
      if (start < 0) start = f;
      quiet = 0;
    } else if (start >= 0 && ++quiet > gap) {
      spans.push([start, f - quiet + 1]);
      start = -1;
      quiet = 0;
    }
  }
  if (start >= 0) spans.push([start, n]);
  const pad = 0.25;
  const out: [number, number][] = [];
  for (const [a, b] of spans) {
    let s = Math.max(0, a * 0.03 - pad);
    const e = Math.min(x.length / rate, b * 0.03 + pad);
    if (e - s < 0.4) continue;
    while (e - s > 28) {
      out.push([s, s + 28]);
      s += 28;
    }
    out.push([s, e]);
  }
  return out;
}

/** What the model writes for no speech at all. */
function noise(t: string): boolean {
  const s = t.trim();
  return !s || /^[\[(].*[\])]$/.test(s) || /^(you|\.+)$/i.test(s);
}

let worker: Worker | null = null;
let seq = 0;
function ask(msg: any, onLoad?: (loaded: number, total: number) => void): Promise<any> {
  worker ||= new Worker("/asr/worker.js", { type: "module" });
  const id = ++seq;
  return new Promise((resolve, reject) => {
    // The worker itself failing (a file it needs missing, out of memory) is an
    // answer too: say so rather than wait for ever, and start afresh next time.
    const fail = (e: ErrorEvent | Event) => {
      worker?.removeEventListener("message", on);
      worker?.terminate();
      worker = null;
      reject(new Error((e as ErrorEvent).message || "the speech worker stopped"));
    };
    const files = new Map<string, [number, number]>();
    const on = (e: MessageEvent) => {
      const m = e.data || {};
      if (m.type === "loading") {
        files.set(m.file, [m.loaded, m.total]);
        let l = 0;
        let t = 0;
        for (const [a, b] of files.values()) {
          l += a;
          t += b;
        }
        onLoad?.(l, t);
        return;
      }
      if (m.id !== id) return;
      worker!.removeEventListener("message", on);
      worker!.removeEventListener("error", fail);
      if (m.type === "error") reject(new Error(m.message));
      else resolve(m);
    };
    worker!.addEventListener("message", on);
    worker!.addEventListener("error", fail, { once: true });
    worker!.postMessage({ ...msg, id }, msg.audio ? [msg.audio.buffer] : []);
  });
}

/** The meeting, line by line, each with who said it and when (seconds from
 *  the start of the recording). */
export async function transcribe(
  voices: Voice[],
  onProgress?: (p: Progress) => void,
): Promise<Line[]> {
  await ask({ type: "load" }, (loaded, total) => onProgress?.({ stage: "model", loaded, total }));
  const work: { voice: Voice; audio: Float32Array; at: number }[] = [];
  for (const v of voices) {
    const x = await samples(v.blob);
    for (const [s, e] of speechSpans(x)) {
      work.push({
        voice: v,
        audio: x.slice(Math.floor(s * RATE), Math.ceil(e * RATE)),
        at: v.startMs / 1000 + s,
      });
    }
  }
  const lines: Line[] = [];
  for (let i = 0; i < work.length; i++) {
    onProgress?.({ stage: "listening", done: i, of: work.length });
    const w = work[i];
    const out = await ask({ type: "run", audio: w.audio });
    const chunks: { text: string; timestamp: [number, number | null] }[] = out.chunks?.length
      ? out.chunks
      : [{ text: out.text, timestamp: [0, null] }];
    for (const c of chunks) {
      if (noise(c.text)) continue;
      lines.push({ at: w.at + (c.timestamp?.[0] || 0), name: w.voice.name, text: c.text.trim() });
    }
  }
  onProgress?.({ stage: "writing" });
  lines.sort((a, b) => a.at - b.at);
  // One person speaking on, in a row, is one paragraph.
  const merged: Line[] = [];
  for (const l of lines) {
    const last = merged[merged.length - 1];
    if (last && last.name === l.name && l.at - last.at < 45) last.text += " " + l.text;
    else merged.push({ ...l });
  }
  return merged;
}

function stamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** The transcript as a plain text file. */
export function transcriptText(title: string, startedAt: number, lines: Line[]): string {
  const when = new Date(startedAt).toLocaleString("en-CA", {
    dateStyle: "long",
    timeStyle: "short",
  });
  const head = [
    title,
    when,
    "Transcript made on the host's computer by speech-recognition software. It may contain mistakes.",
    "",
  ];
  return [...head, ...lines.map((l) => `[${stamp(l.at)}] ${l.name}: ${l.text}`)].join("\n") + "\n";
}
