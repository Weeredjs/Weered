// The emoji under a message: what counts as one, and how they're counted.
// Shared by rooms, direct messages and crews (lib/chatHelpers.ts,
// lib/roomState.ts, sockets/messaging.ts).

export type ReactionAgg = { emoji: string; count: number; users: string[] };

/** How many names go out with each emoji; the count has everyone. */
const NAMES_SENT = 12;

// Built from text: the "v" flag is newer than the language level we compile to.
const ONE_EMOJI = new RegExp("^\\p{RGI_Emoji}$", "v");

/** The one emoji a client sent, or "" for anything else: words are for messages. */
export function cleanEmoji(raw: unknown): string {
  const e = typeof raw === "string" ? raw.slice(0, 64).trim() : "";
  return ONE_EMOJI.test(e) ? e : "";
}

/** What a message shows: each emoji in the order it first came, how many gave
 *  it, and the first few who did. */
export function tally(rows: { emoji: string; userId: string }[]): ReactionAgg[] {
  const byEmoji = new Map<string, ReactionAgg>();
  for (const { emoji, userId } of rows) {
    let a = byEmoji.get(emoji);
    if (!a) byEmoji.set(emoji, (a = { emoji, count: 0, users: [] }));
    a.count++;
    if (a.users.length < NAMES_SENT) a.users.push(userId);
  }
  return [...byEmoji.values()];
}

/** The same for many messages at once, by message. */
export function tallyByMessage(
  rows: { targetId: string; emoji: string; userId: string }[],
): Map<string, ReactionAgg[]> {
  const byMsg = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byMsg.get(r.targetId);
    if (list) list.push(r);
    else byMsg.set(r.targetId, [r]);
  }
  return new Map([...byMsg].map(([id, list]) => [id, tally(list)]));
}
