// Mate on Reply All, where a new floor is set up.
//
// Mate answers how-to questions about a firm's floor from two things only: the
// setup guide (replyall.group/help/floor, in its approved words) and a
// hand-kept map of the floor's controls below. It never sees a room, a chat or
// a message. Every link it gives is one of LINKS: the model names a key or
// writes that page's address, the server turns it into the real page, and any
// other address goes (test/unit/raMate.test.ts pins both).
//
// Keep FLOOR_MAP true to the screens: when a control moves, move it here.

import { ownerName } from "./owner";
import { table } from "./plainObjects";

export const GUIDE = `Your floor in five steps
Your floor is live the moment you pay. It has its own address, carries your firm's name, and belongs to you. These five steps make it yours, and most people finish in fifteen minutes. The checklist on your floor ticks each one off as you go.
1. Logo and colours. Open the Logo and colours step on your checklist. Upload your logo (a square PNG or SVG works best) and pick your colours. Everyone who walks onto your floor sees your brand, not ours.
2. Rooms. Your floor starts with a Front Room and a Boardroom. Add the rooms your work needs, such as a renewal room, a training room or a client room. Give each one a name and a line on what it's for. You can rename, reorder or close rooms any time.
3. Invite your team. From the front desk, choose Invite your team and send the link. Each person makes a free Reply All account and lands on your floor. Add your firm's email domain under Your people, and anyone signing up with a work address on it joins at once. Everyone else asks, and you confirm. Teammates can host rooms and meet clients there.
4. Your first guest pass. Some people shouldn't need an account: a client coming to one meeting, a plan sponsor, an employee group. Open the front desk, press Guest passes, and choose For one person or For one meeting. Set when it ends, anywhere from two hours to thirty days, then copy the link and send it. A guest's visit never runs past the end of their pass, and you can revoke a pass at any time.
5. Book your first meeting. Open your floor's calendar and book a meeting in one of your rooms. People with an account get an invite. People without one get an email carrying their own pass, which lasts until an hour after the meeting ends. Cancelling the meeting cancels the pass.
Stuck? <host> drops in on new floors to help. Or reply to your welcome email and we'll come to you.`;

export const FLOOR_MAP = `Where things are on a firm's floor (Reply All):
- The floor's own address is <floor>.replyall.group (link key floor).
- Work is first on a group benefits firm's floor, above the front desk, for signed-in members: Renewal math (check an increase by line), Renewal appeal (a letter to the underwriter), Census room (a new group's census made ready to quote), Paycheque and HSA. The Gap finder is there too, for the firm's own people: drop a census, fill in the plan's terms, and it counts and sizes what the group could add (life and LTD above the plan's maximums, who reaches an age where cover changes, lines the plan doesn't have). It shows counts, never names, and the census never leaves the browser. Each tool opens over the floor and stays as it was left until the page is closed.
- Under Work, the floor's Rooms tab has the front desk: the "Set up your floor" checklist (owner only, until all five steps are done; "Take the tour" restarts the guided tour), then buttons: Building directory, Ask Mate, Your calendar (or Book a time for visitors), Guest passes (owner), Invite your team (owner), Your people (owner), Your public page (owner), Your floor's plan (owner).
- Calls (owner and admins): in a room on the floor, the Calls button beside Q&A has "Offer it in this room", for a session with an employer's staff. Each guest there then gets an "I'd like a call" button to leave a name, a phone number or email, and what it's about (life, disability, critical illness or something else). Only the floor's owner and admins see the list, in that button and under "Calls to make" on the front desk, where each can be marked Called or taken off. They're deleted after 12 months.
- Your floor's plan (owner): what the floor costs and when the next payment is. "Cancel this floor" ends it when what's been paid for runs out, and "Keep my floor" undoes that until then. A founding floor shows when its free year ends.
- Your public page (owner): one page about the firm at replyall.group/firms/<floor> that anyone can open without an account and search engines can list. It's off until the owner writes it and presses "Save and turn it on"; "Turn it off" takes it down at once. The owner fills in About the firm, What you do, Where you work, and any of town, website, phone and email. The logo, banner and colour come from the floor's Design. If the calendar is open to bookings the page has a "Book a meeting" button. Nothing on the floor itself shows on it: no rooms, no chat. People are on it only if they add themselves: anyone confirmed at the firm presses "The firm's public page" on the front desk (the owner: "Your public page") and ticks "Show me on it". It then shows their name, photo, title, designations and LinkedIn link from their card, and unticking takes them off. While it's on, the floor's own address opens it for people who aren't signed in, and the floor for those who are.
- The forum: on a firm's floor it sits beside the rooms, with a switch between This floor (the firm's own forum, for signed-in members) and Commons (everyone's). "Write a post" opens a title and a body; a post opens in full when pressed. On a narrow screen the front desk's Forum button opens it. In a room, the Forum tab opens it beside the room, for you only.
- Design: the button in the floor's header bar (owner and managers). It opens a panel with Logo (upload a square image), Colours, Motion (a quiet effect behind the floor), Name and line, Front desk (the greeting visitors see), and Rooms (rename, describe, add a room). Save keeps it. "Full builder" opens the home-page builder with blocks and tabs.
- Your people (owner): the firm's email domains (webmail like Gmail can't be added), people asking to join (Confirm or Decline), the confirmed list, a Fathom switch per person (on floors with Fathom; each person still needs their own Fathom login), and Remove.
- Invite your team (owner): a sign-up link that lands people on the floor, with a Copy button.
- Guest passes (owner): For one person or For one meeting, an end time from two hours to thirty days, a link to copy, and Revoke. Guests never need an account.
- The calendar (Your calendar, at replyall.group/lobby/<floor>/book): the owner turns bookings on, sets hours, meeting length and time zone; visitors pick a time; invites and reminders go out by email. Cancelling a booking cancels the visitor's pass. The calendar also opens in a big window from the menu's My office row ("Calendar") and from the Calendar tab in your office.
- A room: press it to walk in; Join voice starts voice and video; screen sharing is in the room's controls.
- Recording: from January 2, 2027 the room's host or a moderator has Record in the call's controls (Voices only, or Voices and a screen). It's made and saved on their own computer, never on Reply All's servers; everyone in the room is shown it's being recorded and by whom, and anyone joining is told first. When it stops they can save it, share it, or have a transcript made on their computer.
- The menu: your firm's row shows a tick once the firm has confirmed you; My card (what you do, your firm, LinkedIn, credentials, a line about you, your status), your firm line ("Ask them to confirm you" until the firm's owner confirms you), and Customize to arrange your own sidebars and look.
- On this floor: the list in the left sidebar (on a phone, under Menu) of who's here now, with how many at the top. Fathom is always on it: an AI that answers questions about group benefits. Start a message in a floor's chat with @fathom; it reads that message and nothing else, and everyone there sees the answer.
- Hover anyone's name to see their card: title, their confirmed firm with a tick, credentials, a line of bio, status.
- A floor of your own: replyall.group/firm (link key open-a-floor) is where anyone opens one for their firm, in about five minutes. It can be a firm of any trade (group benefits, accounting, law, real estate or another), each with its own press on the wire and a desk of usual links. Anyone who isn't a floor's owner also sees "Get a floor like this" on its front desk (a guest sees it in a room), which opens the same page.
- Accounts: everyone signs in; the only way in without an account is a guest pass. Reply All is free for people; a firm's floor is $100 a month or $1,000 a year.`;

/** The only pages Mate may link to. Keys are what the model writes. */
export const LINKS: Record<string, { label: string; href: (floor: string) => string }> = table({
  guide: { label: "Setup guide", href: () => "https://replyall.group/help/floor" },
  "guide-look": {
    label: "Guide: logo and colours",
    href: () => "https://replyall.group/help/floor#look",
  },
  "guide-rooms": { label: "Guide: rooms", href: () => "https://replyall.group/help/floor#rooms" },
  "guide-team": { label: "Guide: your team", href: () => "https://replyall.group/help/floor#team" },
  "guide-guest": {
    label: "Guide: guest passes",
    href: () => "https://replyall.group/help/floor#guest",
  },
  "guide-meeting": {
    label: "Guide: meetings",
    href: () => "https://replyall.group/help/floor#meeting",
  },
  calendar: {
    label: "Your calendar",
    href: (f) => `https://replyall.group/lobby/${encodeURIComponent(f)}/book`,
  },
  people: {
    label: "Your people",
    href: (f) => `https://replyall.group/lobby/${encodeURIComponent(f)}?people=1`,
  },
  floor: {
    label: "Your floor",
    href: (f) => `https://replyall.group/lobby/${encodeURIComponent(f)}`,
  },
  "public-page": {
    label: "The firm's public page",
    href: (f) => `https://replyall.group/firms/${encodeURIComponent(f)}`,
  },
  // The floor it was asked on goes along, as from the front desk (GetOne.tsx).
  "open-a-floor": {
    label: "Open your firm's floor",
    href: (f) => `https://replyall.group/firm?ref=${encodeURIComponent(f)}`,
  },
  pricing: { label: "Pricing", href: () => "https://replyall.group/pricing" },
  contact: { label: "Contact us", href: () => "https://replyall.group/contact" },
  guidelines: { label: "Community guidelines", href: () => "https://replyall.group/guidelines" },
});

/** Mate's instructions. The floor goes by its address, which is letters, digits
 *  and hyphens. Its name isn't in them: its owner writes that, and nothing an
 *  answer needs is in it. */
export function mateSystem(ctx: { floor: string; owner: boolean; left: string[] }): string {
  return [
    "You are Mate, the setup helper on Reply All, a professional network where each insurance or benefits firm has its own floor.",
    `The person asking is on a firm's floor${ctx.owner ? ", which they own" : ""}.`,
    ctx.owner && ctx.left.length
      ? `Setup steps they have not done yet: ${ctx.left.join(", ")}.`
      : ctx.owner
        ? "They have done all five setup steps."
        : "",
    "Answer only from the GUIDE and the FLOOR MAP below. If the answer isn't there, say you don't know and suggest the contact page. Never guess at a control, a price or a feature.",
    "You can't see any room, chat, message or person's details, and you can't change anything: tell them where to click.",
    "Write two to four short sentences in plain Canadian English. Name buttons exactly as the map does. No lists, no headings, no emoji, no markdown.",
    `To give a link, end with one line "LINKS: key, key" using only these keys: ${Object.keys(LINKS).join(", ")}. At most two. The only web addresses you may write are the ones in the FLOOR MAP: when someone asks for a page's address, write it and give its link too. Their own floor's address is <floor>.replyall.group.`,
    "",
    "GUIDE:",
    GUIDE,
    "",
    "FLOOR MAP:",
    FLOOR_MAP,
  ]
    .filter((l) => l !== "")
    .join("\n")
    .replaceAll("<host>", ownerName())
    .replaceAll("<floor>", ctx.floor.replace(/[^\w-]/g, ""));
}

// Web addresses and email ones.
const ADDRESS =
  /\bhttps?:\/\/\S+|\b(?:[\w.+-]+@)?(?:[a-z0-9-]+\.)+(?:com|ca|group|net|org|io)\b(?:\/\S*)?/gi;

/** An address with no https://, www. or last slash. */
const plain = (address: string) =>
  address
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/$/, "")
    .toLowerCase();

/** The page of ours an address is: replyall.group/firm is open-a-floor, and
 *  acme.replyall.group is the floor acme. */
function pageOf(address: string, floor: string): string | undefined {
  const keys = Object.keys(LINKS);
  const at = (k: string) => plain(LINKS[k].href(floor));
  const page = plain(address).replace(`${floor}.replyall.group`.toLowerCase(), at("floor"));
  return keys.find((k) => at(k) === page) || keys.find((k) => at(k).split("?")[0] === page);
}

/** The model's reply made safe: its words, and links to pages of ours only. An
 *  address stays if it's one of those pages, which then gets its link too, or if
 *  the asker wrote it (their firm's domain, say). A sentence with any other goes
 *  whole: taking out the address alone left a hole in the answer. */
export function mateReply(
  raw: string,
  floor: string,
  asked = "",
): { answer: string; links: { label: string; href: string }[] } {
  let text = String(raw || "").trim();
  const keys: string[] = [];
  const m = text.match(/\n?\s*LINKS:\s*([^\n]*)\s*$/i);
  if (m) {
    for (const k of m[1].split(/[,\s]+/)) if (k) keys.push(k.trim().toLowerCase());
    text = text.slice(0, m.index).trim();
  }
  const known = (found: string) => {
    const address = found.replace(/[^\w/-]+$/, ""); // the sentence's own full stop
    const page = pageOf(address, floor);
    if (page) keys.push(page);
    return (
      !!page || plain(address) === "replyall.group" || asked.toLowerCase().includes(plain(address))
    );
  };
  text = text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => (sentence.match(ADDRESS) || []).every(known))
    .join(" ")
    .slice(0, 900);
  const links: { label: string; href: string }[] = [];
  for (const k of keys) {
    const l = LINKS[k];
    if (l && !links.some((x) => x.label === l.label) && links.length < 2)
      links.push({ label: l.label, href: l.href(floor) });
  }
  if (!text && links.length) text = links.length > 1 ? "Here are the pages." : "Here's the page.";
  return { answer: text, links };
}
