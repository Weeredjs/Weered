// Where someone is between a Reply All room's door and its call
// (components/room/PreJoin.tsx). ask: choosing microphone and camera; waiting:
// chosen, still at the door; done: in the call; away: turned away, and the
// room's own card says so.
export type DoorPhase = "ask" | "waiting" | "done" | "away";

/** After the door's answer changes. Knocking again picks up where they were, so
 *  being let in the second time starts the call just as the first would have. */
export function doorPhase(now: DoorPhase, joinStatus: string, chosen: boolean): DoorPhase {
  if (joinStatus === "denied" || joinStatus === "banned") return "away";
  if (now !== "away") return now;
  return chosen ? "waiting" : "ask";
}
