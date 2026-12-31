// What's new in the building, for the Commons' title band
// (components/office/CommonsNotices.tsx). Newest first. Each is something a member
// can use today: add one here when it ships, in the building's own words.
export type OfficeNews = { date: string; title: string; line: string };

export const OFFICE_NEWS: OfficeNews[] = [
  {
    date: "2026-12-28",
    title: "The building, for real",
    line: "Press The building: a tower on Halifax harbour, under the sky and weather Halifax has right now. A lit window is a room with someone in it. Turn it, come closer, and press a floor to fly in.",
  },
  // Members' notice of the recording change (Privacy Policy, section 13), a week
  // ahead of it: RECORDING_FROM in the API's environment is the day it opens.
  {
    date: "2026-12-26",
    title: "Recording from Jan 2",
    line: "From January 2, a room's host or a moderator can record a meeting on their own computer, with a transcript if they want one. Everyone in the room is told, and it never touches our servers. The Privacy Policy and Terms now say how it works.",
  },
  {
    date: "2026-12-26",
    title: "The news, and what you make of it",
    line: "The Commons opens on the day's stories: the world's top news, or just benefits. Comment on one and a thread opens under it. The building is still here: Customize, then Layouts.",
  },
  {
    date: "2026-12-17",
    title: "Be on your firm's page",
    line: "When your firm's public page is on, add yourself from the front desk: your name, photo, title and LinkedIn link, from your card. Only you can put yourself there, and you can come off any time.",
  },
  {
    date: "2026-12-16",
    title: "A public page for your firm",
    line: "Run a floor? Write one page about the firm that clients can find in a search, with how to reach you and a way to book. It's on the front desk, and off until you turn it on.",
  },
  {
    date: "2026-12-15",
    title: "I'd like a call",
    line: "Running a session for a client's staff? Turn on Calls in the room, and anyone there can ask you to call them. Only the floor's owner and admins see who.",
  },
  {
    date: "2026-12-15",
    title: "Work, first on your firm's floor",
    line: "Renewal math, the appeal letter, the census room and the calculators open right there, and stay as you left them.",
  },
  {
    date: "2026-12-15",
    title: "The gap finder",
    line: "On your firm's floor: drop a census, add the plan's terms, and see what the group could add, counted and sized. The file never leaves your browser.",
  },
  {
    date: "2026-12-05",
    title: "Your own office",
    line: "A room of your own that floats with you or pins to your firm's floor. Your status shows wherever your name does.",
  },
  {
    date: "2026-12-05",
    title: "Private and Confidential rooms",
    line: "Choose who's invited as you open a room. Confidential is locked from the start and carries a shield.",
  },
  {
    date: "2026-12-05",
    title: "The Arsenal",
    line: "Upload a PDF, a picture or a spreadsheet, and put it on the room's screen for everyone in it.",
  },
  {
    date: "2026-12-05",
    title: "Fathom in the room",
    line: "Link your Fathom desk, then bring a renewal to the room: the team works one case together.",
  },
  {
    date: "2026-12-05",
    title: "Favourite spots",
    line: "Pin the rooms you're usually in to your card, so people know where to find you.",
  },
];

/** "today", "yesterday", "3 days ago", or the date itself after a fortnight. */
export function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (!Number.isFinite(t)) return "";
  const days = Math.floor((now - t) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return new Date(t).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

/** One of the Commons' updates: something new here, or its forum's notice. */
export type OfficeUpdate = { when: string; title: string; line: string; href?: string };

/** The Commons' own notices and what's new, newest first. */
export function officeUpdates(
  notices: { id: string; title: string; createdAt: string }[],
): OfficeUpdate[] {
  return [
    ...notices.map((n) => ({
      when: n.createdAt,
      title: n.title,
      line: "",
      href: `/forum/${n.id}`,
    })),
    ...OFFICE_NEWS.map((n) => ({ when: n.date, title: n.title, line: n.line })),
  ].sort((a, b) => Date.parse(b.when) - Date.parse(a.when));
}

const NEWS_DAYS = 14;
/** Recent enough to say on the page itself; the rest wait in the list. */
export function stillNews(when: string, now = Date.now()): boolean {
  const t = Date.parse(when);
  return Number.isFinite(t) && now - t < NEWS_DAYS * 86_400_000;
}
