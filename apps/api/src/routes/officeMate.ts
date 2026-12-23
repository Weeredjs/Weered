// Mate on a Reply All floor (lib/raMate.ts; James 2026-12-06).
//
//   POST /office/mate   { q, floor, history? }  ->  { answer, links }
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
import { LINKS, mateReply, mateSystem } from "../lib/raMate";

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
        select: { id: true, name: true, ownerId: true, deletedAt: true },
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
              ? "That's all the questions I can take from you today. The setup guide has every step, and James is happy to drop in: reply to your welcome email."
              : "I'm resting for the rest of today. The setup guide has every step.",
          links: [guideLink],
        });

      const owner = lobby.ownerId === u.id;
      const done = owner ? await setupOf(lobby.id).catch(() => null) : null;
      const left = done ? STEPS.filter((s) => !done[s.key]).map((s) => s.label.toLowerCase()) : [];

      // The conversation so far, from the page: a few turns, plain text only.
      const history = (Array.isArray(b.history) ? b.history : [])
        .slice(-6)
        .map((t: any) => ({
          role: t?.role === "assistant" ? "assistant" : "user",
          content: String(t?.text || "").slice(0, 600),
        }))
        .filter((t) => t.content);
      const messages: { role: "user" | "assistant"; content: string }[] = [];
      for (const t of history) {
        const last = messages[messages.length - 1];
        if (last && last.role === t.role) last.content += `\n${t.content}`;
        else messages.push(t as any);
      }
      while (messages.length && messages[0].role !== "user") messages.shift();
      if (messages.length && messages[messages.length - 1].role === "user")
        messages[messages.length - 1].content += `\n${q}`;
      else messages.push({ role: "user", content: q });

      try {
        const res = await ai.messages.create({
          model: MODEL(),
          max_tokens: 350,
          system: mateSystem({ floorName: lobby.name, owner, left }),
          messages,
        });
        const raw = (res?.content || [])
          .filter((c: any) => c?.type === "text")
          .map((c: any) => c.text)
          .join("\n");
        const out = mateReply(raw, lobby.id);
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
        return reply.send({ ok: true, ...out });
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
