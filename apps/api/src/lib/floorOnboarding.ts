// A bought floor's first day (James 2026-12-05, via Daily Ops and to me: "Someone
// buys a floor and they get a tutorial to set it up or a guide. They go from
// there. I can drop in on new lobbies to assist as tech support"; his notice:
// "Email to me").
//
// - floorOpened: James hears of every new floor at once, with its link. The
//   owner's welcome goes out only while ONBOARDING_MAIL=on: its words wait for
//   James's approval (Daily Ops drafts them).
// - setupOf: the five steps, read from what the floor already holds, so the
//   checklist ticks itself off.
// - the first-day pass: a floor a day old with steps left goes on James's list
//   (James 2026-12-06: "24 hours should be fine for this")
//   (one email), and its owner gets a nudge while ONBOARDING_MAIL=on.
import { existsSync, readFileSync } from "node:fs";
import { writeJsonFile } from "./jsonStore";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "./prisma";
import { sendMail } from "./email";
import { swallow } from "./logger";
import { activeTenantFloors, readTenants } from "./officeTenants";
import { readCal } from "./floorCalendar";
import { readAff } from "./floorAffiliation";
import { industryOf } from "./industries";

const ORIGIN = "https://replyall.group";
export const ONBOARDING_FILE = () =>
  process.env.FLOOR_ONBOARDING_FILE || "/opt/weered/floor-onboarding.json";
// Scotia Blue's inbox (James 2026-12-06: "try and keep things isolated to SBT").
const NOTICE_TO = () => process.env.FLOOR_NOTICE_TO || "james@scotiablue.com";
const REPLY_TO = () => process.env.FLOOR_REPLY_TO || "james@scotiablue.com";
/** Owners' mail: on for everyone once ONBOARDING_MAIL=on; before that, only for
 *  a floor opened with a test code (James walks the path himself first). */
export function mailOn(floorId: string): boolean {
  if (process.env.ONBOARDING_MAIL === "on") return true;
  const t = readTenants();
  const code = t.floors.find((f) => f.id === floorId)?.code;
  return !!code && !!t.codes.find((c) => c.code === code)?.test;
}
const fromAddress = () => process.env.CALENDAR_MAIL_FROM || undefined;

type Mark = {
  openedAt?: string;
  noticedAt?: string;
  welcomedAt?: string;
  listedAt?: string;
  nudgedAt?: string;
};
type File = {
  floors: Record<string, Mark>;
  /** Owners who stopped the setup mail (one click in any of it), and when. */
  stopped?: Record<string, string>;
};

// CASL (James 2026-12-06, the privacy and terms answers): the setup mail says
// who it's from with a postal address, and one click stops the rest.
const POSTAL = () =>
  process.env.SBT_MAILING_ADDRESS || "40 Loon Terrace, Bedford, Nova Scotia B4A 3X9";
const stopSecret = () => process.env.JWT_SECRET || "dev-only";
/** The proof in a stop link that it was made for this person. */
export function stopToken(userId: string): string {
  return createHmac("sha256", stopSecret())
    .update(`setup-stop:${userId}`)
    .digest("base64url")
    .slice(0, 24);
}
export function stopLink(userId: string): string {
  return `${ORIGIN}/api/office/setup-mail/stop?u=${encodeURIComponent(userId)}&t=${stopToken(userId)}`;
}
/** Stop this person's setup mail; true if the link was theirs. */
export function stopSetupMail(userId: string, token: string): boolean {
  const a = Buffer.from(String(token || ""));
  const b = Buffer.from(stopToken(userId));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  const file = readFile();
  (file.stopped ||= {})[userId] ||= new Date().toISOString();
  writeFile(file);
  return true;
}
const NL = String.fromCharCode(10);
function footer(userId: string): { text: string; html: string } {
  const link = stopLink(userId);
  return {
    text: [
      "",
      "",
      "--",
      `Reply All, from Scotia Blue Technology, ${POSTAL()}.`,
      `You're getting this because you opened a floor on Reply All. To stop these setup emails: ${link}`,
    ].join(NL),
    html: `<p style="margin-top:24px;padding-top:12px;border-top:1px solid #ddd;color:#5b6b80;font-size:12px">Reply All, from Scotia Blue Technology, ${esc(POSTAL())}.<br>You're getting this because you opened a floor on Reply All. <a href="${esc(link)}">Stop these setup emails</a>.</p>`,
  };
}

function readFile(): File {
  try {
    const f = ONBOARDING_FILE();
    if (existsSync(f)) {
      const j = JSON.parse(readFileSync(f, "utf8"));
      if (j?.floors && typeof j.floors === "object")
        return {
          floors: j.floors,
          stopped: j.stopped && typeof j.stopped === "object" ? j.stopped : {},
        };
    }
  } catch {
    /* empty */
  }
  return { floors: {} };
}
function writeFile(x: File) {
  writeJsonFile(ONBOARDING_FILE(), x, 2);
}

export const STEPS = [
  { key: "look", label: "Add your logo and colours" },
  { key: "rooms", label: "Set up your rooms" },
  { key: "team", label: "Invite your team" },
  { key: "guest", label: "Make your first guest pass" },
  { key: "meeting", label: "Book your first meeting" },
] as const;
export type StepKey = (typeof STEPS)[number]["key"];

/** When a founding floor was handed over (api routes/floorClaims.ts), if it was. */
export function claimedAtOf(floorId: string): number | null {
  const t = readTenants().floors.find((f) => f.id === floorId);
  const at = t?.claimedAt ? Date.parse(t.claimedAt) : NaN;
  return Number.isFinite(at) ? at : null;
}

/** Which of the five steps a floor has done, from what it already holds. On a
 *  floor someone claimed, only what happened after the claim counts for the
 *  people steps: what we did to build it isn't theirs (Daily Ops for James
 *  12-06: a claimer saw "Invite your team" ticked because James stays on as an
 *  admin). The logo and rooms we built stay done, and say so (preparedOf). */
export async function setupOf(floorId: string): Promise<Record<StepKey, boolean>> {
  const since = claimedAtOf(floorId);
  const after = since ? { createdAt: { gte: new Date(since) } } : {};
  const [lobby, rooms, memberRows, passes, events] = await Promise.all([
    prisma.lobby.findUnique({
      where: { id: floorId },
      select: { logoUrl: true, ownerId: true },
    }),
    prisma.room.count({ where: { lobbyId: floorId } }),
    prisma.lobbyMember
      .findMany({
        where: { lobbyId: floorId, ...(since ? { createdAt: { gte: new Date(since) } } : {}) },
        select: { userId: true },
      })
      .catch(() => [] as { userId: string }[]),
    prisma.invite.count({ where: { type: "GUEST", targetId: floorId, ...after } }),
    prisma.event.count({ where: { lobbyId: floorId, ...after } }),
  ]);
  const ok = (iso: string | undefined) => !since || (!!iso && Date.parse(iso) >= since);
  const people = Object.entries(readAff().floors[floorId]?.people || {}).filter(
    ([uid, p]) => uid !== lobby?.ownerId && p.status === "approved" && ok(p.at),
  ).length;
  const members = memberRows.filter((m) => m.userId !== lobby?.ownerId).length;
  const bookings = (readCal().floors[floorId]?.bookings || []).filter((b) =>
    ok(b.createdAt),
  ).length;
  return {
    look: !!lobby?.logoUrl,
    rooms: rooms > 2,
    team: people > 0 || members > 0,
    guest: passes > 0,
    meeting: bookings > 0 || events > 0,
  };
}

/** The steps we did for a founding floor before it was claimed: its look and
 *  its rooms. The checklist says so instead of striking them out. */
export async function preparedOf(floorId: string): Promise<Partial<Record<StepKey, boolean>>> {
  if (!claimedAtOf(floorId)) return {};
  const d = await setupOf(floorId);
  return { look: d.look, rooms: d.rooms };
}

const esc = (s: string) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );

/** A new floor: James hears now; the owner's welcome once its words are approved. */
export async function floorOpened(f: {
  id: string;
  name: string;
  ownerId: string;
  plan: string;
  /** Its trade, and the floor whose "Get one" brought them. */
  industry?: string;
  referredBy?: string;
}) {
  const owner = await prisma.user
    .findUnique({ where: { id: f.ownerId }, select: { name: true, email: true } })
    .catch(() => null);
  const link = `${ORIGIN}/lobby/${encodeURIComponent(f.id)}`;
  // Decide and mark on one fresh read, write, THEN send (2026-12-08): a copy
  // held across the sends erased an unsubscribe made meanwhile.
  const file = readFile();
  const mark = (file.floors[f.id] ||= {});
  const at = new Date().toISOString();
  mark.openedAt ||= at;
  const notice = !mark.noticedAt;
  const welcome = mailOn(f.id) && !!owner?.email && !mark.welcomedAt && !file.stopped?.[f.ownerId];
  if (notice) mark.noticedAt = at;
  if (welcome) mark.welcomedAt = at;
  writeFile(file);
  if (notice) {
    const plan = f.plan === "founding" ? "founding code" : f.plan === "year" ? "yearly" : "monthly";
    // Another trade, and a broker's referral, are worth knowing at a glance.
    const extra = [
      f.industry && f.industry !== "benefits" ? `Trade: ${industryOf(f.industry).label}.` : "",
      f.referredBy ? `Came from ${f.referredBy}'s floor ("Get one"): a referral.` : "",
    ].filter(Boolean);
    await sendMail({
      to: NOTICE_TO(),
      subject: `New floor: ${f.name}`,
      fromName: "Reply All",
      fromAddress: fromAddress(),
      ...(owner?.email ? { replyTo: owner.email } : {}),
      html: `<p><b>${esc(f.name)}</b> just opened a floor (${plan}).</p>${extra.map((x) => `<p>${esc(x)}</p>`).join("")}<p>Owner: ${esc(owner?.name || "unknown")}${owner?.email ? ` &lt;${esc(owner.email)}&gt;` : ""}</p><p><a href="${esc(link)}">${esc(link)}</a></p><p style="color:#5b6b80;font-size:12px">Reply to write to the owner.</p>`,
      text: `${f.name} just opened a floor (${plan}).${extra.map((x) => `\n${x}`).join("")}\n\nOwner: ${owner?.name || "unknown"}${owner?.email ? ` <${owner.email}>` : ""}\n\n${link}\n\nReply to write to the owner.`,
    }).catch(swallow);
  }
  if (welcome && owner?.email) {
    const foot = footer(f.ownerId);
    const first = (owner.name || "").trim().split(/\s+/)[0] || "there";
    await sendMail({
      to: owner.email,
      subject: `Your floor is open: ${f.name}`,
      fromName: "James Stirling · Reply All",
      fromAddress: fromAddress(),
      replyTo: REPLY_TO(),
      html: welcomeHtml(first, f.name, link) + foot.html,
      text: welcomeText(first, f.name, link) + foot.text,
    }).catch(swallow);
  }
}

export function forgetOnboarding(id: string): void {
  const file = readFile();
  if (!file.floors[id]) return;
  delete file.floors[id];
  writeFile(file);
}

/** Something about a floor James has to act on himself. */
export async function tellJames(subject: string, text: string): Promise<void> {
  await sendMail({
    to: NOTICE_TO(),
    subject,
    fromName: "Reply All",
    fromAddress: fromAddress(),
    html: `<p>${esc(text)}</p>`,
    text,
  });
}

// The words are Daily Ops' drafts of 2026-12-05; they go out only once James
// approves them (ONBOARDING_MAIL=on).
function welcomeText(first: string, firm: string, link: string) {
  return `Hi ${first},\n\n${firm}'s floor on Reply All is live: ${link}\n\nIt's yours. Five quick steps make it look and work like your firm: your logo and colours, your rooms, your team, a guest pass for a client, and your first meeting. The checklist on your floor ticks them off as you go, and the guide walks through each one: ${ORIGIN}/help/floor\n\nI'll drop in over the next few days to say hello. If anything's in your way before then, reply to this email.\n\nJames Stirling\nReply All`;
}
function welcomeHtml(first: string, firm: string, link: string) {
  return welcomeText(first, firm, link)
    .split("\n\n")
    .map(
      (p) =>
        `<p>${esc(p)
          .replace(/\n/g, "<br>")
          .replace(esc(link), `<a href="${esc(link)}">${esc(link)}</a>`)}</p>`,
    )
    .join("");
}

/** Floors a day old with steps left: James's list, and the owners' one nudge. */
export async function firstDayPass(now = Date.now()) {
  // Three steps (2026-12-08): look up, then mark on ONE fresh read and write,
  // then send. Marking from a copy held across the sends erased anything
  // written meanwhile, an owner's unsubscribe included.
  const peek = readFile();
  type Due = { t: ReturnType<typeof activeTenantFloors>[number]; left: (typeof STEPS)[number][] };
  const due: Due[] = [];
  for (const t of activeTenantFloors()) {
    // Only floors opened through the self-serve path (floorOpened marks them):
    // never James's own previews, Scotia Blue's or the common spaces.
    const mark = peek.floors[t.id];
    if (t.preview || !mark?.openedAt) continue;
    const opened = Date.parse(mark.openedAt);
    if (!opened || now - opened < 86400_000) continue;
    if (mark.listedAt) continue;
    const steps = await setupOf(t.id).catch(() => null);
    if (!steps) continue;
    due.push({ t, left: STEPS.filter((s) => !steps[s.key]) });
  }
  if (!due.length) return;
  const owners = new Map<string, { name: string | null; email: string | null } | null>();
  for (const { t, left } of due)
    if (left.length && mailOn(t.id) && !owners.has(t.ownerId))
      owners.set(
        t.ownerId,
        await prisma.user
          .findUnique({ where: { id: t.ownerId }, select: { name: true, email: true } })
          .catch(() => null),
      );

  const file = readFile();
  const stuck: string[] = [];
  const nudges: {
    t: Due["t"];
    left: Due["left"];
    owner: { name: string | null; email: string };
  }[] = [];
  for (const { t, left } of due) {
    const mark = (file.floors[t.id] ||= {});
    if (mark.listedAt) continue; // another pass got here first
    mark.listedAt = new Date(now).toISOString();
    if (!left.length) continue;
    stuck.push(
      `${t.name}: ${left.length} left (${left.map((s) => s.label.toLowerCase()).join(", ")}) ${ORIGIN}/lobby/${t.id}`,
    );
    const owner = owners.get(t.ownerId);
    if (mailOn(t.id) && !mark.nudgedAt && !file.stopped?.[t.ownerId] && owner?.email) {
      mark.nudgedAt = new Date(now).toISOString();
      nudges.push({ t, left, owner: { name: owner.name, email: owner.email } });
    }
  }
  writeFile(file);
  const nudged = nudges.length;

  for (const { t, left, owner } of nudges) {
    const foot = footer(t.ownerId);
    const first = (owner.name || "").trim().split(/\s+/)[0] || "there";
    const list = left.map((s) => s.label.toLowerCase()).join(", ");
    const text = `Hi ${first},\n\nYour floor is open, but ${left.length} of the five setup steps are still waiting: ${list}. Each takes a few minutes, and the guide is here: ${ORIGIN}/help/floor\n\nWant a hand? Reply with a time and I'll meet you on your floor.\n\nJames`;
    await sendMail({
      to: owner.email,
      subject: `${t.name}'s floor: ${left.length} steps to go`,
      fromName: "James Stirling · Reply All",
      fromAddress: fromAddress(),
      replyTo: REPLY_TO(),
      html:
        text
          .split("\n\n")
          .map((p) => `<p>${esc(p)}</p>`)
          .join("") + foot.html,
      text: text + foot.text,
    }).catch(swallow);
  }
  if (stuck.length)
    await sendMail({
      to: NOTICE_TO(),
      subject: `Floors stuck in setup: ${stuck.length}`,
      fromName: "Reply All",
      fromAddress: fromAddress(),
      html: `<p>A day in, these floors still have setup steps left:</p><ul>${stuck.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>${nudged === stuck.length ? "<p>Each owner was sent a nudge.</p>" : `<p>${nudged} of ${stuck.length} owners were sent a nudge (onboarding mail is off for the rest).</p>`}`,
      text: `A day in, these floors still have setup steps left:\n\n${stuck.join("\n")}\n\n${nudged === stuck.length ? "Each owner was sent a nudge." : `${nudged} of ${stuck.length} owners were sent a nudge (onboarding mail is off for the rest).`}`,
    }).catch(swallow);
}
