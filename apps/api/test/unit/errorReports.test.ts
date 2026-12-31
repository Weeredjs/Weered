/**
 * What really leaves when this server reports an error (lib/errorReports.ts).
 *
 * The library is started for real, pointed at a listener on this machine, and
 * a small server fails while being asked by somebody whose every part is
 * marked: the address, the headers, the form. What arrives is read as raw text.
 * A later version of the library that finds a new place to put any of it fails
 * here.
 */
import { execFileSync } from "node:child_process";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import * as Sentry from "@sentry/node";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { reportError, startErrorReports } from "../../src/lib/errorReports";

// Put together here: a report shows the lines of code around an error, and those are lines of this file.
const MARK = ["correct", "horse", "battery"].join("-");
const VISITOR = [203, 0, 113, 77].join(".");

const reports: string[] = [];
const called: IncomingHttpHeaders[] = [];
let listener: Server;
let app: FastifyInstance;
let listenerAt = "";
let appAt = "";

const portOf = (s: Server) => (s.address() as AddressInfo).port;

/** What arrived since the last call, as the text that crossed the wire. */
async function arrived(): Promise<string[]> {
  await Sentry.flush(3000);
  await new Promise((r) => setTimeout(r, 50));
  return reports.splice(0);
}
/** The one report in what arrived, read. */
function only(texts: string[]) {
  expect(texts).toHaveLength(1);
  const [, kind, event] = texts[0].split("\n");
  expect(JSON.parse(kind)).toEqual({ type: "event" });
  return JSON.parse(event);
}
function holdsNobody(texts: string[]) {
  expect(texts.join()).not.toContain(MARK);
  expect(texts.join()).not.toContain(VISITOR);
}

const ask = (method: string, address: string, form?: unknown) =>
  fetch(`${appAt}${address}`, {
    method,
    headers: {
      cookie: `weered_token=${MARK}`,
      authorization: `Bearer ${MARK}`,
      referer: `https://weered.ca/invite/${MARK}`,
      "x-forwarded-for": VISITOR,
      "x-something": MARK,
      ...(form ? { "content-type": "application/json" } : {}),
    },
    body: form ? JSON.stringify(form) : undefined,
  });

beforeAll(async () => {
  listener = createServer((q, r) => {
    const parts: Buffer[] = [];
    q.on("data", (d: Buffer) => parts.push(d));
    q.on("end", () => {
      const raw = Buffer.concat(parts);
      if (q.url?.startsWith("/api/"))
        reports.push(
          (q.headers["content-encoding"] === "gzip" ? gunzipSync(raw) : raw).toString("utf8"),
        );
      else called.push(q.headers);
      r.setHeader("content-type", "application/json");
      r.end("{}");
    });
  });
  await new Promise<void>((done) => listener.listen(0, "127.0.0.1", done));
  listenerAt = `127.0.0.1:${portOf(listener)}`;
  // The library also takes a rate from here. Every request is timed, if it's going to time any.
  vi.stubEnv("SENTRY_TRACES_SAMPLE_RATE", "1");
  // And the build's number, from whichever machine it's on (GitHub's say one, a PC doesn't).
  vi.stubEnv("SENTRY_RELEASE", "build1");
  startErrorReports(`http://0123456789abcdef0123456789abcdef@${listenerAt}/1`);

  app = Fastify();
  // As index.ts does it, but for its log.
  app.setErrorHandler((err, req, reply) => {
    reportError(err, req);
    reply.status(500).send({ ok: false });
  });
  app.post("/invites/:token/accept", async (req) => {
    const form = req.body as { email?: { toLowerCase(): string } };
    return { ok: (form as any).nothing.here };
  });
  app.get("/invites/:token", async (req) => {
    throw new Error(`no such invite ${(req.params as { token: string }).token}`, {
      cause: new Error(`Unexpected thing at ${req.url}`),
    });
  });
  app.get("/fine", async (req) => {
    await fetch(`http://${listenerAt}/elsewhere?key=${MARK}`);
    console.log(`asked for ${req.url}`);
    return { ok: true };
  });
  appAt = await app.listen({ port: 0, host: "127.0.0.1" });
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await app.close();
  await Sentry.close(1000);
  await new Promise((done) => listener.close(done));
});

describe("an error report", () => {
  it("says what broke and where, and nothing about who was asking or what they sent", async () => {
    await ask("POST", `/invites/${MARK}/accept?q=${MARK}`, { email: `${MARK}@example.com` });
    const got = await arrived();
    holdsNobody(got);
    const event = only(got);
    expect(Object.keys(event).sort()).toEqual(
      [
        "environment",
        "event_id",
        "exception",
        "level",
        "platform",
        "release",
        "sdk",
        "tags",
        "timestamp",
      ].sort(),
    );
    // What Sentry asks of a report (develop.sentry.dev, event payloads): without these it may be refused.
    expect(event.event_id).toMatch(/^[0-9a-f]{32}$/);
    expect(event.platform).toBe("node");
    expect(event.sdk).toEqual({
      name: "sentry.javascript.node",
      version: Sentry.SDK_VERSION,
      settings: { infer_ip: "never" },
    });
    expect(event.tags).toEqual({ route: "/invites/:token/accept", method: "POST" });
    const [error] = event.exception.values;
    expect([error.type, error.value]).toEqual(["TypeError", "Cannot read properties of undefined"]);
    const last = error.stacktrace.frames.at(-1);
    expect(last.filename).toContain("errorReports.test.ts");
    expect(last.context_line).toContain("nothing.here");
  });

  it("keeps an error's own words at home, and those of the error behind it", async () => {
    await ask("GET", `/invites/${MARK}?k=${MARK}`);
    const got = await arrived();
    holdsNobody(got);
    const { exception, tags } = only(got);
    expect(exception.values.map((v: { value: string }) => v.value)).toEqual([
      "In the server's log",
      "In the server's log",
    ]);
    expect(tags).toEqual({ route: "/invites/:token", method: "GET" });
  });

  it("names the database call that failed and its code, not what was asked of it", async () => {
    const err = Object.assign(
      new Error(
        `\nInvalid \`prisma.user.findMany()\` invocation:\n{ where: { email: "${MARK}" } }\n\nCan't reach database server at \`db.example:5432\``,
      ),
      { name: "PrismaClientKnownRequestError", code: "P1001", meta: { target: MARK } },
    );
    reportError(err);
    const got = await arrived();
    holdsNobody(got);
    const { exception, tags } = only(got);
    expect(exception.values[0]).toMatchObject({
      type: "PrismaClientKnownRequestError",
      value: "prisma.user.findMany(): Can't reach database server",
    });
    expect(tags).toEqual({ code: "P1001" });
  });

  it("is as quiet about something thrown that isn't an error, or that carries a label of its own", async () => {
    reportError({ name: MARK, password: MARK });
    reportError(MARK);
    reportError(undefined);
    reportError(Object.assign(new Error("x"), { name: `${MARK} ${MARK}`, code: MARK }));
    const got = await arrived();
    expect(got).toHaveLength(4);
    holdsNobody(got);
  });

  it("goes without a stack when the error has none: an empty one is refused", async () => {
    reportError(Object.assign(new Error("x"), { stack: undefined }));
    const [error] = only(await arrived()).exception.values;
    expect(Object.keys(error).sort()).toEqual(["mechanism", "type", "value"]);
  });

  it("isn't made for a caller's mistake or another service's bad day", async () => {
    reportError(new SyntaxError(`Unexpected token 'S', "${MARK}" is not valid JSON`));
    reportError(new TypeError("fetch failed"));
    expect(await arrived()).toEqual([]);
  });
});

describe("everything that isn't an error", () => {
  it("stays home: a request that went well, a visit, a message, a timing, a count", async () => {
    for (let i = 0; i < 10; i++) expect((await ask("GET", `/fine?q=${MARK}`)).status).toBe(200);
    Sentry.startSpan({ name: `GET /${MARK}`, op: "http.server", forceTransaction: true }, () => {});
    Sentry.captureMessage(MARK);
    const client = Sentry.getClient()!;
    client.sendSession({
      aggregates: [{ started: new Date().toISOString(), exited: 3 }],
      attrs: { release: MARK },
    });
    client.recordDroppedEvent("sample_rate", "transaction", 4);
    expect(await arrived()).toEqual([]);
  });

  it("puts nothing of the library's on our calls to other services", () => {
    expect(called.length).toBeGreaterThan(0);
    const names = called.flatMap((h) => Object.keys(h));
    expect(names.filter((n) => /sentry|baggage|traceparent/.test(n))).toEqual([]);
  });
});

it("nothing else in the server or the website starts the library or speaks to it", () => {
  const repo = path.resolve(__dirname, "../../../..");
  const users = execFileSync(
    "git",
    ["grep", "--untracked", "-lF", "@sentry/", "--", "apps/api/src", "apps/web"],
    { cwd: repo, encoding: "utf8" },
  );
  expect(users.trim().split(/\r?\n/)).toEqual(["apps/api/src/lib/errorReports.ts"]);
});
