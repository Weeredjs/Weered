// Reply All's filming demo (James 2026-12-07, via Daily Ops: "populate my
// office with one guest user. The commons with 5 other users. Real avatars ...
// Have some more fake users in my Team ... It just has to look populated
// properly."). Made-up people drawn into ONE browser: James's own, signed in,
// after he opens any page with ?demo=on (?demo=off, or signing out, ends it).
// ?demo=show is the same people labelled (James 12-07, for showing prospects
// around live: "it shows it filled out. Regardless of explaining they aren't
// real"): a DEMO pill on each picture, "· Demo" after each name, and a line on
// each card saying it isn't a real member.
//
// Nothing here reaches the server: no accounts, no presence, no mail, no
// search. Everyone else (Lyn, the founding firms) sees the building as it is.
// The portraits are drawn in code (F:/replyall-film/demo/avatars.py, public/
// ra-demo/), per the image rule; the names and firms are invented.

// Prod ids; the filming copy builds with its own (NEXT_PUBLIC_RA_DEMO_*).
const JAMES = process.env.NEXT_PUBLIC_RA_DEMO_USER || "c611a14eda6d2f39a5408fa79";
const FLAG = "ra:demo";
const SBT = "scotiablue";
const SBT_NAME = "Scotia Blue Technology";
const SBT_LOGO =
  "https://api.weered.ca/banners/lobby-logo-c611a14eda6d2f39a5408fa79-1796507852333.webp";
const SBT_CREW = process.env.NEXT_PUBLIC_RA_DEMO_CREW || "cmx53zgml01rhyu9a6pyrnq3u";

// The Commons' rooms and James's own office (prod ids).
const LOUNGE = "JX56wz";
const RENEWAL = "2opcq9";
const QUIET = "MCxY2Q";
const OFFICE = process.env.NEXT_PUBLIC_RA_DEMO_OFFICE || "my-26ed1eb3d731";

export type DemoPerson = {
  id: string;
  slug: string;
  name: string;
  title: string;
  firm: string;
  floor?: string;
  designations?: string[];
  bio?: string;
  status?: string;
  emoji?: string;
  roomId?: string;
  roomName?: string;
  team?: boolean;
  online?: boolean;
  guest?: boolean;
};

export const DEMO_PEOPLE: DemoPerson[] = [
  // In the Commons
  {
    id: "demo-priya",
    slug: "priya-raman",
    name: "Priya Raman",
    title: "Senior Account Executive",
    firm: "Harbourline Benefits Group",
    designations: ["CEBS"],
    bio: "Group benefits for 50 to 500 lives, Halifax and the South Shore.",
    status: "Renewal season",
    emoji: "📈",
    roomId: LOUNGE,
    roomName: "Lounge",
  },
  {
    id: "demo-marcus",
    slug: "marcus-doiron",
    name: "Marcus Doiron",
    title: "Group Benefits Advisor",
    firm: "Tidewater Group Benefits",
    designations: ["GBA"],
    bio: "Small and mid-size groups across New Brunswick.",
    status: "Between meetings",
    emoji: "☕",
    roomId: LOUNGE,
    roomName: "Lounge",
  },
  {
    id: "demo-aileen",
    slug: "aileen-macphee",
    name: "Aileen MacPhee",
    title: "Pension & Benefits Consultant",
    firm: "Northcove Consulting",
    designations: ["CEBS", "RHU"],
    bio: "Plan design, pooling and stop-loss for Island employers.",
    status: "On a renewal",
    emoji: "🧮",
    roomId: RENEWAL,
    roomName: "Renewal Room",
  },
  {
    id: "demo-dev",
    slug: "dev-okafor",
    name: "Dev Okafor",
    title: "Group Sales Manager, Atlantic",
    firm: "Fogline Assurance",
    designations: ["CHS"],
    bio: "Carrier side. Ask me about ASO.",
    status: "Open to questions",
    emoji: "💬",
    roomId: RENEWAL,
    roomName: "Renewal Room",
  },
  {
    id: "demo-hannah",
    slug: "hannah-leger",
    name: "Hannah Léger",
    title: "Benefits Analyst",
    firm: "Saltmarsh Advisory",
    designations: [],
    bio: "Claims experience, census clean-up, renewal prep.",
    status: "Heads down",
    emoji: "🎧",
    roomId: QUIET,
    roomName: "Quiet Room",
  },
  // James's guest, in his office
  {
    id: "demo-tom",
    slug: "tom-brennick",
    name: "Tom Brennick",
    title: "Owner",
    firm: "Brennick Marine Supply",
    designations: [],
    bio: "",
    status: "Guest",
    emoji: "🎟️",
    roomId: OFFICE,
    roomName: "James's office",
    guest: true,
  },
  // James's Team
  {
    id: "demo-sofia",
    slug: "sofia-marchetti",
    name: "Sofia Marchetti",
    title: "Renewal Analyst",
    firm: SBT_NAME,
    floor: SBT,
    designations: ["CEBS"],
    bio: "Renewals, line by line.",
    status: "In the Boardroom",
    emoji: "📊",
    team: true,
    online: true,
  },
  {
    id: "demo-liam",
    slug: "liam-boudreau",
    name: "Liam Boudreau",
    title: "Client Success Lead",
    firm: SBT_NAME,
    floor: SBT,
    designations: [],
    bio: "Onboarding brokers onto Fathom.",
    status: "On a call",
    emoji: "📞",
    team: true,
    online: true,
  },
  {
    id: "demo-grace",
    slug: "grace-osei",
    name: "Grace Osei",
    title: "Benefits Analyst",
    firm: SBT_NAME,
    floor: SBT,
    designations: ["GBA"],
    bio: "Census, claims and the numbers behind them.",
    status: "Available",
    emoji: "✅",
    team: true,
    online: true,
  },
  {
    id: "demo-nate",
    slug: "nate-cormier",
    name: "Nate Cormier",
    title: "Account Manager",
    firm: SBT_NAME,
    floor: SBT,
    designations: [],
    bio: "Broker partnerships, Maritimes.",
    status: "Back at 2",
    emoji: "🚗",
    team: true,
  },
  {
    id: "demo-maya",
    slug: "maya-lindqvist",
    name: "Maya Lindqvist",
    title: "Underwriting Analyst",
    firm: SBT_NAME,
    floor: SBT,
    designations: ["FLMI"],
    bio: "Pooling, trend and target loss ratios.",
    status: "",
    emoji: "",
    team: true,
  },
  {
    id: "demo-ravi",
    slug: "ravi-chandran",
    name: "Ravi Chandran",
    title: "Product Engineer",
    firm: SBT_NAME,
    floor: SBT,
    designations: [],
    bio: "Builds the desk.",
    status: "Shipping",
    emoji: "🚀",
    team: true,
    online: true,
  },
];

const SINCE = "2026-12-01T15:00:00.000Z";

function myId(): string {
  try {
    return String(JSON.parse(localStorage.getItem("weered_user") || "{}")?.id || "");
  } catch {
    return "";
  }
}

/** On only in James's own signed-in browser, after ?demo=on. */
export function demoOn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const f = localStorage.getItem(FLAG);
    return (f === "1" || f === "show") && myId() === JAMES;
  } catch {
    return false;
  }
}

/** ?demo=show: the people say they're a demo. */
function labelled(): boolean {
  try {
    return localStorage.getItem(FLAG) === "show";
  } catch {
    return false;
  }
}
const DEMO_NOTE = "Not a real member: shown to demonstrate Reply All.";
const avatarOf = (p: DemoPerson) =>
  `${typeof location !== "undefined" ? location.origin : ""}/ra-demo/${p.slug}${labelled() ? "-demo" : ""}.svg`;
const statusOf = (p: DemoPerson) => (labelled() ? "Demo" : p.status || "");
const emojiOf = (p: DemoPerson) => (labelled() ? "" : p.emoji || "");
const bioOf = (p: DemoPerson) => (labelled() ? DEMO_NOTE : p.bio || "");
// A tile's picture is too small for its pill to read, so the name says it too.
const nameOf = (p: DemoPerson) => (labelled() ? `${p.name} · Demo` : p.name);
const byId = (id: string) => DEMO_PEOPLE.find((p) => p.id === id);

function presenceOf(p: DemoPerson) {
  return {
    id: p.id,
    name: nameOf(p),
    role: "member",
    lobbyRoleLevel: 1,
    globalRole: "USER",
    tier: "INNOCENT",
    avatarColor: null,
    avatar: avatarOf(p),
    isAway: false,
    livePresence: null,
    statusText: statusOf(p) || null,
    statusEmoji: emojiOf(p) || null,
    nameEffect: null,
    avatarFrame: null,
    lookBg: null,
    bannerUrl: null,
    roomId: p.roomId || null,
    roomName: p.roomName || null,
  };
}

function profileOf(p: DemoPerson) {
  return {
    id: p.id,
    name: nameOf(p),
    bio: bioOf(p),
    statusText: statusOf(p),
    statusEmoji: emojiOf(p),
    avatarFrame: null,
    nameEffect: null,
    joinPolicy: "FRIENDS",
    invitePolicy: "FRIENDS",
    friendStatus: p.team ? "friends" : "none",
    tier: "INNOCENT",
    globalRole: "USER",
    joinedAt: SINCE,
    lastSeen: new Date().toISOString(),
    roomsHosted: 0,
    avatar: avatarOf(p),
    avatarColor: null,
    bannerUrl: null,
    lookBg: null,
    gameAccounts: [],
    primaryCrew: p.team
      ? {
          id: SBT_CREW,
          name: SBT_NAME,
          tag: "SBT",
          logoUrl: null,
          accentColor: null,
          tagShape: "rounded",
          role: "MEMBER",
        }
      : null,
  };
}

function cardOf(p: DemoPerson) {
  return {
    ok: true,
    card: {
      id: p.id,
      name: nameOf(p),
      avatar: avatarOf(p),
      since: SINCE,
      title: p.title,
      firm: p.firm,
      link: null,
    },
    pro: {
      about: bioOf(p),
      bio: bioOf(p),
      location: "",
      website: "",
      specialties: [],
      designations: p.designations || [],
      languages: [],
      company: { about: "", website: "", size: "", lines: [] },
      at: 0,
    },
    affiliation: p.floor ? { floor: p.floor, name: SBT_NAME, logoUrl: SBT_LOGO } : null,
    posts: [],
  };
}

function crewMemberOf(p: DemoPerson) {
  return {
    userId: p.id,
    name: nameOf(p),
    role: "MEMBER",
    avatar: avatarOf(p),
    avatarColor: null,
    online: Boolean(p.online),
    statusText: statusOf(p) || null,
    statusEmoji: emojiOf(p) || null,
    joinedAt: SINCE,
  };
}

/** The demo people a room's live list gains (in-room presence). */
export function withDemoRooms<T extends Record<string, any[]>>(map: T): T {
  if (!demoOn()) return map;
  let out: any = map;
  for (const p of DEMO_PEOPLE) {
    if (!p.roomId || !map[p.roomId]) continue;
    const cur = (out === map ? map : out)[p.roomId] as any[];
    if (cur.some((u) => u?.id === p.id)) continue;
    if (out === map) out = { ...map };
    out[p.roomId] = [
      ...cur,
      {
        id: p.id,
        name: nameOf(p),
        role: "member",
        globalRole: "USER",
        avatar: avatarOf(p),
        statusText: statusOf(p) || null,
        statusEmoji: emojiOf(p) || null,
      },
    ];
  }
  return out;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function patched(res: Response, edit: (j: any) => any): Promise<Response> {
  try {
    const j = await res.clone().json();
    return json(edit(j), res.status);
  } catch {
    return res;
  }
}

let installed = false;

/** Turn the switch from the address bar, and draw the demo into this browser's reads. */
export function installRaDemo() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  try {
    const u = new URL(location.href);
    const q = u.searchParams.get("demo");
    if (q === "on" || q === "show" || q === "off") {
      if (q !== "off" && myId() === JAMES) localStorage.setItem(FLAG, q === "show" ? "show" : "1");
      else localStorage.removeItem(FLAG);
      u.searchParams.delete("demo");
      history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash);
    }
  } catch {}
  const orig = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!demoOn()) return orig(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = String(
      init?.method || (input instanceof Request ? input.method : "GET"),
    ).toUpperCase();
    let path = "";
    try {
      // The filming copy's proxy serves the API at /api/... on the page's origin.
      path = new URL(url, location.href).pathname.replace(/^\/api(?=\/)/, "");
    } catch {
      return orig(input, init);
    }
    // A demo person's own reads never reach the server.
    const own = path.match(
      /\/(profile|office\/card|users|badges\/user)\/(demo-[a-z]+)(\/[a-z]+)?$/,
    );
    if (own) {
      const p = byId(own[2]);
      if (!p) return orig(input, init);
      if (own[1] === "profile") return json(profileOf(p));
      if (own[1] === "office/card") return json(cardOf(p));
      return json({ ok: true, mods: [], badges: [] });
    }
    if (/\/(friends|crews)\/.*demo-/.test(path) && method !== "GET") return json({ ok: true });
    if (method !== "GET") return orig(input, init);
    const res = await orig(input, init);
    if (path === "/lobbies/commons/presence") {
      return patched(res, (j) => {
        const users = Array.isArray(j?.users) ? j.users : [];
        const add = DEMO_PEOPLE.filter(
          (p) => p.roomId && !users.some((x: any) => x?.id === p.id),
        ).map(presenceOf);
        return { ...j, users: [...users, ...add], count: (Number(j?.count) || 0) + add.length };
      });
    }
    if (path === "/crews/mine") {
      return patched(res, (j) => ({
        ...j,
        crews: (Array.isArray(j?.crews) ? j.crews : []).map((c: any) =>
          c?.id !== SBT_CREW
            ? c
            : {
                ...c,
                members: [
                  ...(c.members || []),
                  ...DEMO_PEOPLE.filter(
                    (p) => p.team && !(c.members || []).some((m: any) => m?.userId === p.id),
                  ).map(crewMemberOf),
                ],
              },
        ),
      }));
    }
    return res;
  };
}
