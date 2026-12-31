// A message deleted while the page is open: its words, and any answer still
// quoting them. The server clears both (api lib/unsay.ts); the page cleared
// only the first, so "Gone for you and them" wasn't, until a reload.

/** Direct, crew and group chat. */
export function wiped<T extends { id: string; replyToId?: string | null }>(
  msgs: T[],
  id: string,
  deletedAt: unknown,
): T[] {
  return msgs.map((m) => {
    if (m.id === id) return { ...m, body: "", deletedAt };
    return m.replyToId === id ? { ...m, replyToBody: "" } : m;
  });
}

/** Room and lobby chat, where an answer carries the message it answers. */
export function wipedInRoom<T extends { id: string; replyTo?: any }>(
  msgs: T[],
  id: string,
  deletedAt: number,
): T[] {
  return msgs.map((m) => {
    if (m.id === id) return { ...m, body: "", deletedAt };
    return m.replyTo?.id === id ? { ...m, replyTo: { ...m.replyTo, body: "" } } : m;
  });
}
