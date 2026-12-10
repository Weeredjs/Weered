// Speech to text in the host's own browser (James 2026-12-10, Reply All;
// lib/transcribe.ts). Whisper base (English), run by transformers.js on
// WebAssembly. Every file it needs is served from here, /asr/: the audio never
// leaves this computer and no other site is asked for anything.
import { pipeline, env } from "/asr/transformers.min.js";

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = "/asr/models/";
env.backends.onnx.wasm.wasmPaths = "/asr/ort/";
// Kept in the browser's own cache after the first time.
env.useBrowserCache = true;

const MODEL = "onnx-community/whisper-base.en";
let asr = null;

async function load() {
  if (asr) return asr;
  asr = await pipeline("automatic-speech-recognition", MODEL, {
    device: "wasm",
    dtype: { encoder_model: "q8", decoder_model_merged: "q8" },
    progress_callback: (p) => {
      if (p && p.status === "progress" && p.total)
        self.postMessage({ type: "loading", file: p.file, loaded: p.loaded, total: p.total });
    },
  });
  return asr;
}

self.onmessage = async (e) => {
  const { id, type, audio } = e.data || {};
  try {
    if (type === "load") {
      await load();
      self.postMessage({ id, type: "ready" });
      return;
    }
    if (type === "run") {
      const run = await load();
      const out = await run(audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: true,
      });
      self.postMessage({ id, type: "done", text: out.text || "", chunks: out.chunks || [] });
    }
  } catch (err) {
    self.postMessage({ id, type: "error", message: String((err && err.message) || err) });
  }
};
