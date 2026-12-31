import type { Recording } from "./roomRecorder";

// The recording that has just finished, kept for as long as this page is open
// or until it's saved or thrown away. In memory only: it never leaves the
// computer it was made on.
export type HeldRecording = Recording & { roomName: string };

let held: HeldRecording | null = null;
const watching = new Set<() => void>();

export function holdRecording(r: HeldRecording | null) {
  held = r;
  for (const f of [...watching]) f();
}
export const heldRecording = () => held;
export function watchRecording(f: () => void): () => void {
  watching.add(f);
  return () => {
    watching.delete(f);
  };
}
