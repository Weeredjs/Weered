import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import aiRoutes from "../../src/routes/ai";
import aiBuildRoutes from "../../src/routes/aiBuild";
import aiDescribeRoutes from "../../src/routes/aiDescribe";
import officeAppealRoutes from "../../src/routes/officeAppeal";
import officeMateRoutes from "../../src/routes/officeMate";
import roomsRoutes from "../../src/routes/rooms";
import { getAI, isAIAvailable } from "../../src/lib/ai";
import { aiLeft, forgetAiSpend } from "../../src/lib/aiSpend";
import { answerMention } from "../../src/lib/lobbyHost";
import { answerOperatorDm } from "../../src/lib/operatorDm";
import { getOperatorUserId } from "../../src/lib/notifications";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

// What a member sees once the day's AI money is gone (lib/aiSpend.ts), and that
// it costs them none of their own allowance. The model is a stand-in on this
// machine: nothing here reaches the real one.
const stamp = `${Date.now()}${Math.floor(performance.now())}`;
const FLOOR = `itest-ai-floor-${stamp}`;
const LOBBY = `itest-ai-lobby-${stamp}`;
const ROOM = `itest-ai-room-${stamp}`;
const suites = process.env.OFFICE_SUITES;
const dir = mkdtempSync(join(tmpdir(), "ai-resting-"));
let server: Server;
let asked: any[] = [];
let noCredit = false;
let declines = false;
let app: any;
let me = "";
let friend = "";
let npc = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const q = JSON.parse(body);
      asked.push(q);
      if (noCredit) {
        const message = "Your credit balance is too low to access the Anthropic API.";
        res.writeHead(400, { "content-type": "application/json" });
        return res.end(JSON.stringify({ type: "error", error: { type: "invalid", message } }));
      }
      const plan = { type: "tool_use", id: "t", name: q.tools?.[0]?.name, input: { name: "Den" } };
      const said = [q.tools ? plan : { type: "text", text: "Aye." }];
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: q.model,
          stop_reason: declines ? "refusal" : "end_turn",
          content: declines ? [] : said,
          usage: { input_tokens: 1000, output_tokens: 100 },
        }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  vi.stubEnv("ANTHROPIC_API_KEY", "not-a-key");
  vi.stubEnv("AI_BUILD_MODEL", "claude-sonnet-5-5"); // what the live site builds with
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(server.address() as any).port}`);
  vi.stubEnv("AI_SPEND_FILE", join(dir, "spend.json"));
  vi.stubEnv("MATE_LOG_FILE", join(dir, "mate.jsonl"));
  process.env.OFFICE_SUITES = FLOOR;
  me = (await prisma.user.create({ data: { name: "ada", usernameKey: `itest_ai_${stamp}` } })).id;
  const key = `itest_ai_friend_${stamp}`;
  friend = (await prisma.user.create({ data: { name: "bea", usernameKey: key } })).id;
  const host = { on: true, name: "Sarge", emoji: "x", persona: "gruff", welcomeLines: [] };
  for (const id of [FLOOR, LOBBY])
    await prisma.lobby.create({ data: { id, name: id, ownerId: me, hostConfig: host } as any });
  await prisma.room.create({ data: { id: ROOM, name: "r", lobbyId: LOBBY } });
  npc = (await prisma.roomNpc.create({ data: { roomId: ROOM, name: "Grim", createdBy: me } })).id;
  const authFromHeader = testAuthFromHeader;
  const lobbyAdminAccess = async (req: any) => ({
    user: authFromHeader(req.headers.authorization),
    member: { roleLevel: 5 },
    lobby: await prisma.lobby.findUnique({ where: { id: req.params.id } }),
  });
  app = await buildTestApp(async (a: any) => {
    await aiRoutes(a, { authFromHeader, isAIAvailable, getAI, rooms: new Map() });
    await aiBuildRoutes(a, { authFromHeader, getAI, lobbyAdminAccess } as any);
    await aiDescribeRoutes(a, { authFromHeader, getAI, lobbyAdminAccess } as any);
    await officeAppealRoutes(a, { authFromHeader });
    await officeMateRoutes(a, { authFromHeader });
    await roomsRoutes(a, { authFromHeader, rooms: new Map() } as any);
  });
});
afterAll(async () => {
  await app?.close();
  server.closeAllConnections();
  server.close();
  const ours = { in: [me, friend] };
  await prisma.directMessage.deleteMany({ where: { OR: [{ fromId: ours }, { toId: ours }] } });
  await prisma.room.deleteMany({ where: { id: ROOM } });
  await prisma.lobby.deleteMany({ where: { id: { in: [FLOOR, LOBBY] } } });
  await prisma.user.deleteMany({ where: { id: ours } });
  await prisma.$disconnect();
  vi.unstubAllEnvs();
  if (suites === undefined) delete process.env.OFFICE_SUITES;
  else process.env.OFFICE_SUITES = suites;
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
afterEach(() => void vi.useRealTimers());
beforeEach(() => {
  rmSync(join(dir, "spend.json"), { force: true });
  forgetAiSpend();
  asked = [];
  noCredit = false;
  declines = false;
});

/** Today as it's written down: dollars by whose they are, and the calls. */
const spent = (): any =>
  Object.values(JSON.parse(readFileSync(join(dir, "spend.json"), "utf8")).days).at(-1);
const post = async (url: string, payload: any) => {
  const r = await app.inject({
    method: "POST",
    url,
    payload,
    headers: { authorization: `Bearer ${testToken(me)}` },
  });
  return { status: r.statusCode, body: r.json() };
};
const APPEAL = {
  carrier: "Example Life",
  effective: "2027-02-01",
  lives: "38",
  lines: [{ line: "Dental", asked: "+8%", target: "+4%" }],
  basis: "",
  grounds: ["trend"],
  detail: "",
  outcome: "",
  tone: "collaborative",
};
const talk = () => post(`/rooms/${ROOM}/npcs/${npc}/messages`, { content: "hello" });
const saidToNpc = () => prisma.npcMessage.count({ where: { npcId: npc } });
const mention = async (lobbyId: string) => {
  const refused: string[] = [];
  const body = "@Sarge hello";
  const user = { id: me, name: "ada" };
  await answerMention({ lobbyId, user, body, getAI, refuse: (r) => refused.push(r) });
  return refused;
};

describe("the day's money is gone", () => {
  beforeEach(() => vi.stubEnv("AI_DAILY_USD", "0"));

  it("each says it's done for today, and nobody is asked", async () => {
    // More tries than anyone's allowance: none of them is taken from it.
    for (let i = 0; i < 6; i++) {
      const build = await post("/ai/build/lobby", { prompt: "a den for chess" });
      expect(build).toMatchObject({ status: 503, body: { error: "builder_busy" } });
      const letter = await post("/office/tools/appeal", APPEAL);
      expect(letter.status).toBe(503);
      expect(letter.body.message).toBe("No more letters can be drafted today. Try again tomorrow.");
    }
    const edit = await post(`/ai/build/lobby/${FLOOR}/edit`, { prompt: "make it blue" });
    expect(edit.body.error).toBe("builder_busy");
    const mate = await post("/office/mate", { q: "how do I add a room?", floor: FLOOR });
    expect(mate.body.answer).toMatch(/^I'm done for today, back tomorrow\./);
    expect(mate.body.links).toHaveLength(1);
    const quiz = await post("/ai/quiz", { content: "x".repeat(60) });
    expect(quiz.body.error).toBe("The quiz maker is done for today. Try again tomorrow.");
    expect(await mention(LOBBY)).toEqual(["Sarge is done for today. Try again tomorrow."]);
    expect(asked).toHaveLength(0);
  });

  it("a room's character says so, and what was said to it isn't kept", async () => {
    const r = await talk();
    expect(r.status).toBe(503);
    expect(r.body.message).toBe("Grim is done for today. Try again tomorrow.");
    expect(await saidToNpc()).toBe(0);
  });

  it("the Operator answers a DM with that, once", async () => {
    const op = await getOperatorUserId();
    for (const body of ["hi", "you there?"]) {
      await prisma.directMessage.create({ data: { fromId: me, toId: op, body, site: "weered" } });
      await answerOperatorDm(me, op, false, "weered");
    }
    const said = await prisma.directMessage.findMany({ where: { fromId: op, toId: me } });
    expect(said.map((d) => d.body)).toEqual(["I'm done for today. Try me again tomorrow."]);
  });
});

describe("the account has no credit", () => {
  beforeEach(() => {
    vi.stubEnv("AI_DAILY_USD", "5");
    noCredit = true;
  });

  it("the one who asked is told, and the next one that it's resting", async () => {
    const refused = await mention(LOBBY);
    await vi.waitFor(() =>
      expect(refused).toEqual(["Sarge couldn't answer just now. Try again in a moment."]),
    );
    expect(await mention(FLOOR)).toEqual(["Sarge is resting right now. Try again later."]);
    const mate = await post("/office/mate", { q: "how do I add a room?", floor: FLOOR });
    expect(mate.body.answer).toMatch(/^I'm resting right now\./);
    expect(asked).toHaveLength(1);
  });

  it("the Operator answers a DM with that, once", async () => {
    const op = await getOperatorUserId();
    for (const body of ["hi", "you there?"]) {
      await prisma.directMessage.create({
        data: { fromId: friend, toId: op, body, site: "weered" },
      });
      await answerOperatorDm(friend, op, false, "weered");
    }
    const said = await prisma.directMessage.findMany({ where: { fromId: op, toId: friend } });
    expect(said.map((d) => d.body)).toEqual(["I can't answer right now. Try me again later."]);
  });
});

describe("with money left", () => {
  beforeEach(() => vi.stubEnv("AI_DAILY_USD", "5"));

  it("they answer, and each is counted to the side it's for", async () => {
    expect((await post("/ai/build/lobby", { prompt: "a den for chess" })).status).toBe(200);
    const { build } = spent();
    expect(build).toBeCloseTo(0.003, 6);
    expect(spent()).toMatchObject({ calls: 1, weered: 0, ra: 0 });

    // A floor's builds are Reply All's.
    await post(`/ai/build/lobby/${FLOOR}/edit`, { prompt: "make it blue" });
    const { ra } = spent();
    expect(ra).toBeCloseTo(0.003, 6);
    expect(spent().build).toBe(build);

    expect((await post("/office/tools/appeal", APPEAL)).body.letter).toBe("Aye.");
    expect((await post("/office/mate", { q: "hello", floor: FLOOR })).body.answer).toBe("Aye.");
    expect(spent().ra).toBeGreaterThan(ra);
    expect(spent()).toMatchObject({ calls: 4, build, weered: 0 });
  });

  it("a room's character answers through the meter", async () => {
    // One message to it every three seconds.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 5000 });
    const r = await talk();
    expect(r).toMatchObject({ status: 200, body: { message: { content: "Aye." } } });
    expect(asked[0].messages.at(-1)).toEqual({ role: "user", content: `[${me}]: hello` });
    expect(await saidToNpc()).toBe(2);
    expect(spent().calls).toBe(1);
    expect(aiLeft("weered")).toBeCloseTo(2 - 0.00015, 6);
  });

  it("a DM the model declines still gets an answer", async () => {
    declines = true;
    const op = await getOperatorUserId();
    await prisma.directMessage.create({
      data: { fromId: me, toId: op, body: "go on then", site: "weered" },
    });
    await answerOperatorDm(me, op, false, "weered");
    const last = await prisma.directMessage.findFirst({
      where: { fromId: op, toId: me },
      orderBy: { createdAt: "desc" },
    });
    expect(last?.body).toBe("I can't help with that one.");
    expect(asked).toHaveLength(1);
  });

  it("a host on a floor is Reply All's, and on Weered is Weered's", async () => {
    expect(await mention(LOBBY)).toEqual([]);
    await vi.waitFor(() => expect(spent().weered).toBeGreaterThan(0));
    expect(spent().ra).toBe(0);
    await mention(FLOOR);
    await vi.waitFor(() => expect(spent().ra).toBeGreaterThan(0));
    // Its small limit is all for the answer (lib/shortAnswer.ts).
    expect(asked.map((q) => q.thinking)).toEqual([{ type: "disabled" }, { type: "disabled" }]);
  });
});
