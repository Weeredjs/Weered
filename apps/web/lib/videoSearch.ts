// A room's video search (components/room/RoomStage.tsx). YouTube gives the whole
// site about a hundred searches a day, so the box asks when someone presses
// Enter, never while they type, and says why when it can't.
const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

const WHY: Record<string, string> = {
  sign_in: "Searching is for members. Paste a YouTube link instead.",
  used_up: "Video search is used up for today. Paste a YouTube link instead.",
  rate_limited: "That's a lot of searches. Give it a minute.",
};

type Found = { videoId: string; title: string; channel?: string; thumbnail?: string };

/** What it found, or `say`: the words for why there's nothing to show. */
export async function searchVideos(q: string): Promise<{ results: Found[]; say: string }> {
  const r = await fetch(`${API}/youtube/search?q=${encodeURIComponent(q)}`, {
    credentials: "include",
  }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok)
    return {
      results: [],
      say: WHY[j?.error] || "Video search isn't answering. Paste a YouTube link instead.",
    };
  const results: Found[] = j?.results || [];
  return { results, say: results.length ? "" : `Nothing found for "${q}".` };
}
