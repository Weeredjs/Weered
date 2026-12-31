import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import { redeemAppCode } from "../lib/appSignIn";
import { setAuthCookie } from "../lib/authCookie";

// The phone app trades its one-time code for a session (lib/appSignIn.ts). The
// session goes in the cookie, like every other sign-in's, and isn't in the answer.
export default async function appSessionRoutes(app: FastifyInstance, opts: { JWT_SECRET: string }) {
  app.post(
    "/auth/app-session",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const body: any = (req as any).body || {};
      const who = redeemAppCode(body.code, body.verifier);
      if (!who) return reply.code(400).send({ ok: false, error: "expired" });
      // Looked up again: the account can be suspended or gone since the code was made.
      const user = await prisma.user.findUnique({
        where: { id: who.userId },
        select: { id: true, name: true, banned: true },
      });
      if (!user) return reply.code(400).send({ ok: false, error: "expired" });
      if (user.banned) return reply.code(403).send({ ok: false, error: "account_suspended" });
      setAuthCookie(
        reply,
        jwt.sign({ sub: user.id, name: user.name }, opts.JWT_SECRET, { expiresIn: "7d" }),
      );
      return reply.send({ ok: true, isNew: who.isNew, user: { id: user.id, name: user.name } });
    },
  );
}
