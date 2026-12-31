import { weeredToast } from "./toast";

// What one message takes, said while the text is still in the box. Too long a
// line of room chat was refused after the box was cleared, and a direct or crew
// message was cut at the limit without a word (hardening 2026-12-22).

/** Room chat (api sockets/messaging.ts CHAT_BODY_MAX). */
export const CHAT_MAX = 4000;
/** Direct, crew and group messages. */
export const DIRECT_MAX = 2000;

export function fits(body: string, most: number): boolean {
  if (body.length <= most) return true;
  weeredToast.error(
    `That's ${body.length.toLocaleString()} characters, and one message takes ${most.toLocaleString()}. Send it in parts.`,
  );
  return false;
}

/** Whether an edit or a delete went (`sendRaw`'s answer), said when it didn't.
 *  The box it was typed in stays open. */
export function handed(went: unknown): boolean {
  if (went) return true;
  weeredToast.warn("You're not connected right now. Try again in a moment.");
  return false;
}

/** The server closes a connection that sends it more than 256 KB at once. */
const FRAME_MAX = 200_000;

/** A message as the socket carries it, or null for one too big to send. */
export function asFrame(msg: object): string | null {
  const raw = JSON.stringify(msg);
  if (raw.length <= FRAME_MAX) return raw;
  weeredToast.error("That's too much to send at once.");
  return null;
}
