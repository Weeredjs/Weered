// POST /office/tools/appeal: Reply All's renewal appeal tool (lib/appealLetter.ts).
// Signed-in members only (each letter is a paid model call), ten a day. The
// form holds a client's renewal figures: it is never stored or logged, not even
// on an error; only the fact that a letter was drafted reaches the log.
import type { FastifyInstance } from "fastify";
import { getAI } from "../lib/ai";
import { aiSpent } from "../lib/aiSpend";
import { takeAiBudget } from "../lib/aiBudget";
import { log } from "../lib/logger";
import { APPEAL_SYSTEM, appealUserMessage, readAppeal } from "../lib/appealLetter";

type Opts = { authFromHeader: (h?: string) => { id: string; guest?: boolean } | null };

export const APPEAL_MODEL = "claude-sonnet-5-5";

export default async function officeAppealRoutes(app: FastifyInstance, opts: Opts) {
  app.post(
    "/office/tools/appeal",
    { config: { rateLimit: { max: 6, timeWindow: "1 minute" } }, bodyLimit: 64 * 1024 },
    async (req, reply) => {
      const u = opts.authFromHeader((req.headers as any).authorization);
      if (!u || (u as any).guest || (u as any).isGuest)
        return reply
          .code(401)
          .send({ ok: false, error: "sign_in", message: "Sign in to draft a renewal appeal." });
      const read = readAppeal((req as any).body);
      if (!read.ok)
        return reply.code(400).send({ ok: false, error: "form", message: read.message });
      const ai = await getAI("ra");
      if (!ai)
        return reply.code(503).send({
          ok: false,
          error: "off",
          message: aiSpent("ra")
            ? "No more letters can be drafted today. Try again tomorrow."
            : "Letters can't be drafted right now. Try again later.",
        });
      if (!takeAiBudget(u.id, "appeal"))
        return reply.code(429).send({
          ok: false,
          error: "limit",
          message: "That's today's ten letters. Try again tomorrow.",
        });
      try {
        const r = await ai.messages.create(
          {
            model: APPEAL_MODEL,
            max_tokens: 2000,
            thinking: { type: "between_tools" },
            system: [{ type: "text", text: APPEAL_SYSTEM, cache_control: { type: "ephemeral" } }],
            messages: [{ role: "user", content: appealUserMessage(read.input) }],
          },
          { timeout: 90_000, maxRetries: 0 },
        );
        const letter = (r?.content || [])
          .filter((c: any) => c?.type === "text")
          .map((c: any) => String(c.text || ""))
          .join("")
          .trim();
        if (!letter || r?.stop_reason === "max_tokens") {
          log.warn("[appeal] no complete letter", { stop: r?.stop_reason });
          return reply.code(502).send({
            ok: false,
            error: "draft",
            message: "The draft didn't come back whole. Try again.",
          });
        }
        log.info("[appeal] drafted", {
          lines: read.input.lines.length,
          out: r?.usage?.output_tokens,
        });
        return reply.send({ ok: true, letter });
      } catch (e: any) {
        // The status only: the error could echo the request.
        log.warn("[appeal] model call failed", { status: e?.status });
        return reply
          .code(502)
          .send({ ok: false, error: "draft", message: "That didn't work. Try again in a minute." });
      }
    },
  );
}
