// Fathom, asked about from Reply All (James 2026-12-06: "For the users without
// a fathom subscription, leave all the fathom links everywhere. But when they
// click fathom desk, it should go to a contact form overlay ... Goes [to] me").
//
//   POST /office/fathom/ask   { firm, renewals?, message }
//
// A signed-in member's note, mailed to James (Scotia Blue's inbox, as the
// floor notices are) with the member's own address to reply to.
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { sendMail } from "../lib/email";
import { log } from "../lib/logger";

type Opts = { authFromHeader: (h?: string) => any };
const TO = () => process.env.FATHOM_ASK_TO || process.env.FLOOR_NOTICE_TO || "james@scotiablue.com";
const line = (v: unknown, n: number) =>
  String(v || "")
    .replace(/[<>\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export default async function fathomAskRoutes(app: FastifyInstance, opts: Opts) {
  app.post(
    "/office/fathom/ask",
    { config: { rateLimit: { max: 3, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const u = opts.authFromHeader((req.headers as any)?.authorization);
      if (!u || u.guest || u.isGuest) return reply.code(401).send({ ok: false, error: "sign_in" });
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const firm = line(b.firm, 100);
      const renewals = line(b.renewals, 40);
      const message = String(b.message || "")
        .replace(/[<>]/g, "")
        .trim()
        .slice(0, 2000);
      if (!firm || message.length < 5)
        return reply
          .code(400)
          .send({
            ok: false,
            error: "fields",
            message: "Your firm and a line about what you're after.",
          });
      const acct = await prisma.user.findUnique({
        where: { id: u.id },
        select: { name: true, email: true, proTitle: true },
      });
      const name = acct?.name || u.name || "A member";
      const text = `${name}${acct?.proTitle ? ` (${acct.proTitle})` : ""} asked about Fathom from Reply All.\n\nFirm: ${firm}${renewals ? `\nRenewals a year: ${renewals}` : ""}\nEmail: ${acct?.email || "none on the account"}\n\n${message}`;
      const sent = await sendMail({
        to: TO(),
        subject: `Fathom: ${name}, ${firm}`,
        fromName: "Reply All",
        fromAddress: process.env.CALENDAR_MAIL_FROM || undefined,
        ...(acct?.email ? { replyTo: acct.email } : {}),
        text,
        html: text
          .split("\n\n")
          .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
          .join(""),
      }).catch(() => null);
      log.info("[fathom ask]", u.id, !!sent);
      if (!sent)
        return reply
          .code(502)
          .send({ ok: false, error: "send", message: "That didn't send. Try again in a minute." });
      return reply.send({ ok: true });
    },
  );
}
