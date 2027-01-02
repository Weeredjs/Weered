// What someone is told when a room won't let them in, and why
// (components/room/RoomDenied.tsx). `again` is the words of a button that tries
// the door once more: where the answer was "not now" rather than "no". `page` is
// the words of a link to the page of the community whose door it is.
export type Refused = {
  reason?: string;
  minLevel?: number;
  minutes?: number;
  by?: string;
  lobbyId?: string;
};
type Said = { title: string; body: string; icon?: string; again?: string; page?: string };

export function refusal(
  info: Refused,
  at: { lobby: string; office: boolean; pro: boolean; guest: boolean },
): Said {
  const { lobby, office, pro, guest } = at;
  const by = info.by ? ` (${info.by})` : "";
  const place = pro ? "floor" : "community";
  const staff = Number(info.minLevel) >= 4;
  const mins = Number(info.minutes) || 10;
  switch (info.reason) {
    case "confidential":
      return {
        title: "Confidential room",
        body: "Only the people invited can come in. Ask whoever opened it to add you.",
      };
    case "dnd":
      return {
        title: "Do not disturb",
        body: guest
          ? "Their door is closed for now. Try again a little later."
          : "Their door is closed for now. Send them a message, or try again later.",
        icon: "🚪",
        again: "Try the door again",
      };
    case "released":
      return {
        title: "Back at the door",
        body: "They've asked you to step out for now. Knock when you'd like to come in again.",
        icon: "🚪",
        again: "Knock again",
      };
    case "kicked":
      return {
        title: "You were removed from this room",
        body: `A moderator${by} removed you. You can come back in ${mins} minute${mins === 1 ? "" : "s"}.`,
      };
    case "banned":
      return {
        title: "You're banned from this room",
        body: `A moderator${by} banned you from this room. Its moderators can lift it.`,
      };
    case "place_gated":
      return {
        title: "Not open to you",
        body: "Whoever lives here decides who comes in: friends only, ask first, or closed. Their Home page says which.",
        page: "Their page",
      };
    case "join_first":
      return {
        title: "Members only",
        body: `This room is for members of ${lobby}. Its page says how to join.`,
        icon: "🔒",
        page: "See how to join",
      };
    case "level_required":
      return {
        title: staff ? "Staff only" : "Members only",
        body: staff
          ? `This room is for ${lobby}'s staff.`
          : `This room opens once ${lobby}'s staff give you access.`,
        icon: "🔒",
      };
    case "staff_only":
      return { title: "Staff only", body: "This room is for the site's own staff.", icon: "🔒" };
    case "lobby_banned":
      return {
        title: "Removed from this community",
        body: `${lobby}'s staff have banned you from its rooms.`,
      };
    case "lobby_kicked":
      return {
        title: "Removed from this community",
        body: `${lobby}'s staff removed you from the community.`,
      };
    case "lobby_deleted":
      return {
        title: `This ${place} has closed`,
        body: `The ${place} this room belonged to isn't there any more.`,
      };
    case "room_closed":
      return {
        title: "This room has closed",
        body: "Whoever opened it has closed it since. Ask them for a link to the new one.",
      };
    case "out_of_scope":
      return {
        title: "Your pass doesn't open this room",
        body: "You're a guest here, and your pass is for somewhere else. Ask whoever invited you for a link to this room.",
        icon: "🔒",
      };
    case "private_meeting":
      return { title: "Entry denied", body: "This is a private meeting room." };
    case "rate_limited":
      return {
        title: "Entry denied",
        body: "You've opened a lot of new rooms in the last hour. Try again in a little while.",
      };
    default:
      // Their own "Not now", from the host who saw the knock.
      return office || pro
        ? {
            title: "Not just now",
            body: "They saw your knock, but can't let you in just yet. Give it a few minutes, then knock again.",
            icon: "🚪",
            again: "Knock again",
          }
        : { title: "Entry denied", body: "A moderator declined your request" };
  }
}
