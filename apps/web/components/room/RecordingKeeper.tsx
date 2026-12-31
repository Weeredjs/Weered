"use client";

// Holds a finished recording above the pages; its sheet loads only when there
// is one (components/room/RecordingSheet.tsx).
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { heldRecording, watchRecording } from "@/lib/recordingHold";

const RecordingSheet = dynamic(() => import("./RecordingSheet"), { ssr: false });

export default function RecordingKeeper() {
  const held = useSyncExternalStore(watchRecording, heldRecording, () => null);
  return held ? <RecordingSheet key={held.startedAt} result={held} /> : null;
}
