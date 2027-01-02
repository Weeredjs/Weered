// Why a call didn't start, in words. The page kept "Token error 403" and never
// showed even that: Join went back to Join as if nothing had been pressed
// (2027-01-01).

/** What the voice pass was refused with (api routes/voice.ts). */
const REFUSED: Record<string, string> = {
  unauthorized: "You've been signed out. Sign in again to join the call.",
  not_admitted: "You're not in the room yet. Once you're let in, you can join its call.",
  kicked: "You were taken out of this room a few minutes ago. You can join its call again shortly.",
  banned: "You can't join this room's call.",
  lobby_banned: "You can't join this room's call.",
  out_of_scope: "Your link is for another room, so it doesn't open this one's call.",
  private_meeting: "This call is for the people it was set up for.",
  staff_only: "This room's call is for its staff.",
  level_required: "This room's call is for members with a higher role.",
  join_first: "This room's call is for members. Join on the community's page first.",
  place_gated: "Whoever lives here decides who joins their calls.",
  text_only: "This room is for writing only. It has no call.",
  room_not_found: "This room has closed.",
};

export class CallRefused extends Error {
  constructor(readonly code: string) {
    super(code || "refused");
  }
}

export function callTrouble(e: unknown): string {
  if (e instanceof CallRefused)
    return REFUSED[e.code] || "The call didn't start. Try again in a moment.";
  // The voice server couldn't be reached, which a pass it did give can't show.
  return "The call couldn't connect. Some work networks and VPNs block calls: try again, or join from your phone.";
}
