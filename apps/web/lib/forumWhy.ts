// Why something in the forum didn't go through, in words: a post, a comment, an
// edit, a vote, or any of them under a news story, which is a thread there too.

type Refusal = { error?: string; message?: string; reason?: string } | null | undefined;

/** It's on a board for its members, and they aren't one. */
export const forMembers = (no: Refusal) => /^(join_first|place_gated)$/.test(no?.error || "");

/** `no` is what the server answered, its code alone, or nothing when it
 *  couldn't be reached. */
export function whyNot(no: Refusal | string): string {
  const said = typeof no === "string" ? { error: no } : no || {};
  const code = `${said.error || ""} ${said.message || ""}`;
  // First: "automod_blocked" has "locked" in it.
  if (/automod/i.test(code)) return ruled(said.reason || "");
  if (/unauthorized|sign_in|guest_forbidden/i.test(code)) return "Sign in to join in.";
  if (/join_first/i.test(code)) return "That's for members. Join first, then try again.";
  if (/place_gated/i.test(code)) return "Whoever lives here decides who joins in.";
  if (/banned/i.test(code)) return "You can't post here.";
  if (/story_gone/i.test(code)) return "That story has left the page.";
  if (/not.found/i.test(code)) return "That isn't here any more.";
  if (/locked/i.test(code)) return "This thread is closed to new comments.";
  if (/deleted_by_author/i.test(code)) return "Whoever wrote that deleted it, so it stays down.";
  if (/taken_down/i.test(code)) return "A moderator took that down, so it can't be changed.";
  if (/not_yours|forbidden|only lobby/i.test(code)) return "That isn't yours to change.";
  if (/mod-only/i.test(code)) return "Only moderators post in that section.";
  if (/too long/i.test(code)) return "That's too long. Trim it a little.";
  if (/rate_limited/i.test(code)) return "That's a lot at once. Give it a minute.";
  return "That didn't go through. Try again.";
}

/** One of the community's own forum rules (api routes/forum-mod.ts) said no. */
function ruled(reason: string): string {
  const [, word] = /^blocked word: (.+)/.exec(reason) || [];
  if (word) return `"${word}" isn't allowed here. Try other words.`;
  const [, host] = /^disallowed link host: (.+)/.exec(reason) || [];
  if (host) return `Links to ${host} aren't allowed here.`;
  if (/^account age/.test(reason)) return "Your account is too new to post here yet.";
  if (/^lobby karma/.test(reason)) return "You need a few more points here before you can post.";
  return "The word filter stopped that one. Try other words.";
}
