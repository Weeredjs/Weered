// Mate on a Reply All floor (lib/raMate.ts).
//
//   POST /office/mate   { q, floor, talk? }  ->  { answer, links, talk }
//
// `talk` is the id of the conversation so far, from the last answer: what was
// said in it is the server's own record (lib/mateTalk.ts), never the page's.
//
// One small model call per question. Signed-in members only (guests have a
// pass, not a floor to set up), on a firm's floor. Capped per person per day
// and across everyone per day, so a busy day can't run up the bill. Each
// question is kept, short, in MATE_LOG_FILE so the setup can be smoothed from
// what people actually ask.
import type { FastifyInstance } from "fastify";
import { appendFile } from "node:fs/promises";
import { getAI } from "../lib/ai";
import { aiSpent } from "../lib/aiSpend";
import { log, swallow } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { isOfficeFloor } from "../lib/officeFloors";
import { STEPS, setupOf } from "../lib/floorOnboarding";
import { keepTalk, openTalk } from "../lib/mateTalk";
import { LINKS, mateReply, mateSystem } from "../lib/raMate";
import { trimToSentence, withoutThinking } from "../lib/shortAnswer";
import { ownerFirst } from "../lib/owner";

type Opts = { authFromHeader: (h?: string) => any };

const MODEL = () => process.env.MATE_MODEL || "claude-haiku-5-5";
const PER_PERSON = () => Number(process.env.MATE_PER_PERSON_DAY || 40);
const PER_DAY = () => Number(process.env.MATE_PER_DAY || 1500);
const LOG_FILE = () => process.env.MATE_LOG_FILE || "/opt/weered/ra-mate-log.jsonl";

// Counts for today (UTC); the API is one process, so memory is enough.
let day = "";
let total = 0;
const per = new Map<string, number>();
function spend(userId: string): "ok" | "person" | "all" {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    total = 0;
    per.clear();
  }
  if (total >= PER_DAY()) return "all";
  const n = per.get(userId) || 0;
  if (n >= PER_PERSON()) return "person";
  per.set(userId, n + 1);
  total++;
  return "ok";
}

const guideLink = { label: LINKS.guide.label, href: LINKS.guide.href("") };

export default async function officeMateRoutes(app: FastifyInstance, opts: Opts) {
  app.post(
    "/office/mate",
    { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = opts.authFromHeader((req.headers as any)?.authorization);
      if (!u || u.guest || u.isGuest)
        return reply
          .code(401)
          .send({ ok: false, error: "sign_in", message: "Sign in to ask Mate." });
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const q = String(b.q || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 500);
      if (!q) return reply.code(400).send({ ok: false, error: "empty" });
      const floorId = String(b.floor || "");
      if (!isOfficeFloor(floorId)) return reply.code(404).send({ ok: false, error: "not_found" });
      const lobby = await prisma.lobby.findUnique({
        where: { id: floorId },
        select: { id: true, ownerId: true, deletedAt: true },
      });
      if (!lobby || lobby.deletedAt) return reply.code(404).send({ ok: false, error: "not_found" });

      const ai = await getAI("ra");
      if (!ai)
        return reply.send({
          ok: true,
          answer: aiSpent("ra")
            ? "I'm done for today, back tomorrow. The setup guide has every step."
            : "I'm resting right now. The setup guide has every step.",
          links: [guideLink],
        });

      const room = spend(String(u.id));
      if (room !== "ok")
        return reply.send({
          ok: true,
          answer:
            room === "person"
              ? `That's all the questions I can take from you today. The setup guide has every step, and ${ownerFirst()} is happy to drop in: reply to your welcome email.`
              : "I'm resting for the rest of today. The setup guide has every step.",
          links: [guideLink],
        });

      const owner = lobby.ownerId === u.id;
      const done = owner ? await setupOf(lobby.id).catch(() => null) : null;
      const left = done ? STEPS.filter((s) => !done[s.key]).map((s) => s.label.toLowerCase()) : [];

      const who = String(u.id);
      const talk = openTalk(who, lobby.id, b.talk);

      try {
        const res = await ai.messages.create({
          model: MODEL(),
          max_tokens: 350,
          ...withoutThinking(MODEL()),
          system: mateSystem({ floor: lobby.id, owner, left }),
          messages: [...talk.turns, { role: "user", content: q }],
        });
        const raw = (res?.content || [])
          .filter((c: any) => c?.type === "text")
          .map((c: any) => c.text)
          .join("\n");
        const theirs = talk.turns.filter((t) => t.role === "user").map((t) => t.content);
        const out = mateReply(
          trimToSentence(raw, res?.stop_reason === "max_tokens"),
          lobby.id,
          [...theirs, q].join("\n"),
        );
        void appendFile(
          LOG_FILE(),
          `${JSON.stringify({ at: new Date().toISOString(), floor: lobby.id, owner, q: q.slice(0, 300), a: out.answer.length })}\n`,
        ).catch(swallow);
        if (!out.answer)
          return reply.send({
            ok: true,
            answer: "I'm not sure about that one. The setup guide has every step.",
            links: [guideLink],
          });
        keepTalk(who, lobby.id, talk, q, out.answer);
        return reply.send({ ok: true, ...out, talk: talk.id });
      } catch (e) {
        log.error("[mate]", e);
        return reply.send({
          ok: true,
          answer: "I couldn't answer just now. Try again in a moment, or open the setup guide.",
          links: [guideLink],
        });
      }
    },
  );
}
