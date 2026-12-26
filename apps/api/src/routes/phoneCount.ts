import type { FastifyInstance } from "fastify";
import { countPhone } from "../lib/phoneCount";
import { isStaffUser } from "../lib/isStaffUser";
import { swallow } from "../lib/logger";

// Reply All's pages say "an iPhone" or "an Android phone" when they open on
// one (web lib/phoneCount.ts), and the day's total goes up by one
// (lib/phoneCount.ts). Staff aren't counted: our own phones are here every day
// and would drown out everyone else's.
export default async function phoneCountRoutes(
  app: FastifyInstance,
  opts: { authFromHeader: (h?: string) => { id: string } | null },
) {
  app.post(
    "/visit/phone",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const phone = (req.body as any)?.phone;
      if (phone !== "ios" && phone !== "android")
        return reply.code(400).send({ ok: false, error: "bad_phone" });
      const u = opts.authFromHeader(req.headers.authorization);
      if (!(u && (await isStaffUser(u.id)))) {
        try {
          countPhone(phone, `${req.ip}|${String(req.headers["user-agent"] || "").slice(0, 300)}`);
        } catch (e) {
          swallow(e);
        }
      }
      return reply.code(204).send();
    },
  );
}
