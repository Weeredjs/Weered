const CHAT_WORDS: Record<string, string> = {
  blocked_word: "It has a word this community doesn't allow.",
  blocked_domain: "It has a link this community doesn't allow.",
  account_too_new: "Your account is too new to post here yet.",
  account_too_new_links: "Your account is too new to post links here yet.",
  bad_attachment: "That picture can't be posted.",
};

/** Why a message was refused. The server sends a sentence, or a short code. */
export function chatRefusal(msg: { reason?: unknown; message?: unknown }): string {
  const reason = String(msg.reason || "");
  if (msg.message) return String(msg.message);
  if (CHAT_WORDS[reason]) return CHAT_WORDS[reason];
  return !reason || /^[a-z_]+$/.test(reason) ? "That message can't be posted here." : reason;
}

/** Why a room isn't open to this person. The reasons are the server's; the
 *  words follow the web's (apps/web/components/room/RoomDenied.tsx). */
export type Refusal = { reason?: string; minLevel?: number; minutes?: number; by?: string };

export function refusalWords(r: Refusal): { title: string; body: string; retry: boolean } {
  const by = r.by ? ` (${r.by})` : "";
  const minutes = Number(r.minutes) || 10;
  switch (r.reason) {
    case "kicked":
      return {
        title: "You were removed from this room",
        body: `A moderator${by} removed you. You can come back in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
        retry: true,
      };
    case "banned":
      return {
        title: "You're banned from this room",
        body: `A moderator${by} banned you from this room. Its moderators can lift it.`,
        retry: false,
      };
    case "closed":
      return { title: "Room closed", body: `This room was closed${by}.`, retry: false };
    case "level_required":
      return Number(r.minLevel) >= 4
        ? {
            title: "Staff only",
            body: "This room is for the community's staff.",
            retry: false,
          }
        : {
            title: "Members only",
            body: "This room opens once the community's staff give you access.",
            retry: true,
          };
    case "staff_only":
      return { title: "Staff only", body: "This room is for Weered's staff.", retry: false };
    case "lobby_banned":
      return {
        title: "Removed from this community",
        body: "Its staff have banned you from its rooms.",
        retry: false,
      };
    case "lobby_kicked":
      return {
        title: "Removed from this community",
        body: "Its staff removed you from the community.",
        retry: false,
      };
    case "lobby_deleted":
      return { title: "Room closed", body: "This community no longer exists.", retry: false };
    case "place_gated":
      return {
        title: "Not open to you",
        body: "Whoever lives here decides who comes in: friends only, ask first, or closed.",
        retry: true,
      };
    case "private_meeting":
      return { title: "Entry denied", body: "This is a private meeting room.", retry: false };
    case "confidential":
      return {
        title: "Confidential room",
        body: "Only the people invited can come in. Ask whoever opened it to add you.",
        retry: true,
      };
    case "dnd":
      return {
        title: "Do not disturb",
        body: "Their door is closed for now. Send them a message, or try again later.",
        retry: true,
      };
    case "rate_limited":
      return {
        title: "Entry denied",
        body: "You've opened a lot of new rooms in the last hour. Try again in a little while.",
        retry: true,
      };
    case undefined:
      return { title: "Entry denied", body: "A moderator declined your request.", retry: true };
    default:
      return { title: "Entry denied", body: "This room isn't open to you.", retry: true };
  }
}
