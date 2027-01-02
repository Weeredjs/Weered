import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import sharp from "sharp";
import { isAllowedRaster } from "../lib/sharpSafety";
import * as fs from "fs";
import * as path from "path";
import crypto from "crypto";
import { dHash, hamming, screenImage } from "../lib/imageModeration";
import { diskLow, takeUpload } from "../lib/diskRoom";
import { takesFile } from "../lib/bigBody";
import { roomOnFloor } from "../lib/pictureRules";
import { verifiedEmailOf } from "../lib/verifiedEmail";
import type { CreateNotification } from "../lib/notifications";

// Chat image attachments. Gated by notoriety/tier, re-encoded to WebP
// (strips EXIF + kills polyglots), perceptual-hashed against a permanent
// block ledger, optionally ML-screened server-side, thumbnailed, and
// expiring for free-tier uploads.

const UP_DIR = path.join(process.cwd(), "uploads", "chat");
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_DIM = 2048;
const THUMB_DIM = 640;
const MIN_NOTORIETY = Number(process.env.MEDIA_MIN_NOTORIETY || 100);
const TRUST_NOTORIETY = Number(process.env.MEDIA_TRUST_NOTORIETY || 1000);
const FREE_TTL_DAYS = Number(process.env.MEDIA_FREE_TTL_DAYS || 7);
const PAID_TIERS = new Set(["INDICTED", "FELON", "CONDEMNED", "KINGPIN"]);
const AUTO_HIDE_REPORTS = 3;
// Where a picture is served from, for the link staff open from a report.
const SITE_BASE = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

function ensureDir() {
  try {
    fs.mkdirSync(UP_DIR, { recursive: true });
  } catch (e) {
    swallow(e);
  }
}

// dHash / hamming / screenImage now live in ../lib/imageModeration (shared
// with avatar + banner uploads).

type Opts = {
  authFromHeader: (h?: string) => { id: string } | null;
  isStaff: (role?: string) => boolean;
  createNotification?: CreateNotification;
};

export default async function chatMediaRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader, isStaff, createNotification } = opts;
  ensureDir();

  const staffNow = async (userId: string) => {
    const me = await prisma.user
      .findUnique({ where: { id: userId }, select: { globalRole: true } })
      .catch(() => null);
    return isStaff(me?.globalRole);
  };
  /** Every open report of a picture is answered when staff decide about it. */
  const answerReports = (id: string, status: "ACTIONED" | "DISMISSED", staffId: string) =>
    prisma.report
      .updateMany({
        where: { context: `attachment:${id}`, status: "OPEN" },
        data: { status, reviewedAt: new Date(), reviewedById: staffId },
      })
      .catch(swallow);

  // Eligibility — the attach button asks this to render lock state. ?room= is
  // the chat it's for: a Reply All floor's has its own rule (lib/pictureRules.ts).
  app.get("/chat/media/eligibility", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false });
    const user: any = await prisma.user.findUnique({
      where: { id: u.id },
      select: { notoriety: true, tier: true, mediaBannedUntil: true } as any,
    });
    if (!user) return reply.code(401).send({ ok: false });
    const banned = user.mediaBannedUntil && new Date(user.mediaBannedUntil).getTime() > Date.now();
    const paid = PAID_TIERS.has(String(user.tier));
    const earned = paid || user.notoriety >= MIN_NOTORIETY;
    const floor =
      !earned && (await roomOnFloor(String((req as any).query?.room || "").slice(0, 120)));
    const proven = floor && !!(await verifiedEmailOf(u.id));
    const allowed = !banned && (earned || proven);
    return reply.send({
      ok: true,
      allowed,
      // On a floor, a confirmed e-mail is all it takes, and that's what's missing.
      ...(floor && !proven ? { confirmEmail: true } : {}),
      banned: !!banned,
      bannedUntil: user.mediaBannedUntil || null,
      notoriety: user.notoriety,
      required: MIN_NOTORIETY,
      trusted: paid || user.notoriety >= TRUST_NOTORIETY,
      permanent: paid,
    });
  });

  // Upload — base64 data-URL body (same convention as avatar uploads).
  app.post(
    "/chat/upload",
    {
      ...takesFile(16 * 1024 * 1024, (req) => authFromHeader(req.headers.authorization)),
      schema: { tags: ["chatMedia"] },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const user: any = await prisma.user.findUnique({
        where: { id: u.id },
        select: { notoriety: true, tier: true, mediaBannedUntil: true } as any,
      });
      if (!user) return reply.code(401).send({ ok: false, error: "unauthorized" });
      if (user.mediaBannedUntil && new Date(user.mediaBannedUntil).getTime() > Date.now()) {
        return reply
          .code(403)
          .send({ ok: false, error: "media_banned", until: user.mediaBannedUntil });
      }
      const paid = PAID_TIERS.has(String(user.tier));
      const body: any = (req as any).body || {};
      const dataUrl = String(body.image || "");
      const roomId = String(body.roomId || "").slice(0, 120);
      if (!paid && user.notoriety < MIN_NOTORIETY) {
        const floor = await roomOnFloor(roomId);
        if (!floor || !(await verifiedEmailOf(u.id)))
          return reply.code(403).send({
            ok: false,
            error: "locked",
            notoriety: user.notoriety,
            required: MIN_NOTORIETY,
            ...(floor ? { confirmEmail: true } : {}),
          });
      }

      const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,(.+)$/);
      if (!m) return reply.code(400).send({ ok: false, error: "bad_image" });
      let buf: Buffer;
      try {
        buf = Buffer.from(m[2], "base64");
      } catch {
        return reply.code(400).send({ ok: false, error: "bad_image" });
      }
      if (buf.length > MAX_BYTES)
        return reply.code(413).send({ ok: false, error: "too_large", maxBytes: MAX_BYTES });
      if (!isAllowedRaster(buf)) return reply.code(400).send({ ok: false, error: "bad_image" });
      if (diskLow(process.cwd())) return reply.code(507).send({ ok: false, error: "no_room" });
      if (!takeUpload(u.id, "chat", 200))
        return reply.code(429).send({ ok: false, error: "too_many_uploads" });

      let full: Buffer, thumb: Buffer;
      try {
        // The 40 MP cap every other upload has (lib/imageModeration.ts): a small
        // file that unpacks to hundreds of millions of pixels is refused.
        const img = sharp(buf, { animated: false, limitInputPixels: 40_000_000 }).rotate(); // bakes EXIF orientation, then EXIF is dropped by re-encode
        full = await img
          .resize(MAX_DIM, MAX_DIM, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
        thumb = await sharp(buf, { limitInputPixels: 40_000_000 })
          .rotate()
          .resize(THUMB_DIM, THUMB_DIM, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 74 })
          .toBuffer();
      } catch {
        return reply.code(400).send({ ok: false, error: "bad_image" });
      }

      const phash = await dHash(full).catch(() => "");
      if (phash) {
        const blocked = await prisma.blockedImageHash.findMany({ select: { phash: true } });
        const hit = blocked.find((b: any) => hamming(b.phash, phash) <= 4);
        if (hit) {
          await prisma.user
            .update({
              where: { id: u.id },
              data: { mediaBannedUntil: new Date(Date.now() + 90 * 86400_000) } as any,
            })
            .catch(swallow);
          log.warn(`[media] blocked-hash reupload by ${u.id} (${phash})`);
          return reply.code(403).send({ ok: false, error: "blocked_content" });
        }
      }

      const screen = await screenImage(full);
      if (!screen.ok) return reply.code(403).send({ ok: false, error: "failed_screen" });

      const id = crypto.randomBytes(10).toString("hex");
      const fname = `${id}.webp`,
        tname = `${id}.t.webp`;
      ensureDir();
      fs.writeFileSync(path.join(UP_DIR, fname), full);
      fs.writeFileSync(path.join(UP_DIR, tname), thumb);

      const outMeta = await sharp(full).metadata();
      const trusted = paid || user.notoriety >= TRUST_NOTORIETY;
      const expiresAt = paid ? null : new Date(Date.now() + FREE_TTL_DAYS * 86400_000);
      const att = await prisma.chatAttachment.create({
        data: {
          uploaderId: u.id,
          roomId,
          url: `/chat/media/${fname}`,
          thumbUrl: `/chat/media/${tname}`,
          width: outMeta.width || 0,
          height: outMeta.height || 0,
          bytes: full.length,
          phash,
          trusted,
          expiresAt,
        },
      });
      return reply.send({
        ok: true,
        attachment: {
          id: att.id,
          url: att.url,
          thumbUrl: att.thumbUrl,
          w: att.width,
          h: att.height,
          trusted,
          expiresAt,
        },
      });
    },
  );

  // Serving — webp only, no sniffing, immutable (filenames are random ids).
  app.get("/chat/media/:file", async (req, reply) => {
    const file = String((req as any).params?.file || "");
    if (!/^[a-f0-9]{20}(\.t)?\.webp$/.test(file)) return reply.code(404).send();
    const fp = path.join(UP_DIR, file);
    if (!fs.existsSync(fp)) return reply.code(404).send();
    // A picture hidden by reports is not served until staff have looked at
    // it: it went on showing to everyone who opened the room (fan-out audit,
    // 2026-11-13). Cached an hour rather than for good, so a hide takes hold.
    const att = await prisma.chatAttachment
      .findFirst({
        where: { url: `/chat/media/${file.replace(".t.webp", ".webp")}` },
        select: { status: true },
      })
      .catch(() => null);
    // Staff see a hidden one: they're who decides about it, and its link in
    // their report was dead (hardening 2026-12-22).
    if (att && att.status !== "ACTIVE") {
      const me = authFromHeader((req as any).headers?.authorization);
      if (att.status !== "HIDDEN" || !me || !(await staffNow(me.id))) return reply.code(404).send();
    }
    reply.header("Content-Type", "image/webp");
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header(
      "Cache-Control",
      att && att.status !== "ACTIVE" ? "private, no-store" : "public, max-age=3600",
    );
    reply.header("Content-Disposition", "inline");
    return reply.send(fs.createReadStream(fp));
  });

  // Report — auto-hides at threshold pending staff review.
  app.post(
    "/chat/attachments/:id/report",
    {
      schema: { tags: ["chatMedia"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false });
      const id = String((req as any).params?.id || "");
      const att = await prisma.chatAttachment.findUnique({ where: { id } });
      if (!att || att.status === "REMOVED") return reply.code(404).send({ ok: false });
      // One report per account per picture (hardening pass, 2026-11-13). A
      // report is a row in the staff's own report queue, filed against the
      // uploader with the picture attached, and the count is the number of
      // different accounts that reported it, so repeats and races add nothing.
      const context = `attachment:${id}`;
      const about = { targetType: "USER" as const, targetId: att.uploaderId, context };
      if (att.uploaderId !== u.id) {
        const mine = await prisma.report.findFirst({
          where: { ...about, reporterId: u.id },
          select: { id: true },
        });
        if (!mine) {
          const recent = await prisma.report.count({
            where: { reporterId: u.id, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } },
          });
          if (recent >= 5) return reply.code(429).send({ ok: false, error: "report_rate_limit" });
          await prisma.report.create({
            data: {
              ...about,
              reporterId: u.id,
              reason: "OTHER",
              note: "Reported a picture in chat.",
              bodySnapshot: `${SITE_BASE}${att.url}`,
            },
          });
        }
      }
      // Reports staff have already answered don't count again.
      const reporters = await prisma.report.findMany({
        where: { ...about, status: "OPEN" },
        distinct: ["reporterId"],
        select: { reporterId: true },
      });
      const updated = await prisma.chatAttachment.update({
        where: { id },
        data: {
          reports: reporters.length,
          ...(reporters.length >= AUTO_HIDE_REPORTS && att.status === "ACTIVE"
            ? { status: "HIDDEN" }
            : {}),
        },
      });
      return reply.send({ ok: true, status: updated.status });
    },
  );

  // Staff queue + removal. Removal: files deleted, hash permanently
  // blocked, uploader notoriety slashed + media-banned 30d.
  app.get("/staff/attachments", async (req, reply) => {
    const u: any = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false });
    const me: any = await prisma.user.findUnique({
      where: { id: u.id },
      select: { globalRole: true },
    });
    if (!isStaff(me?.globalRole)) return reply.code(403).send({ ok: false });
    const rows = await prisma.chatAttachment.findMany({
      where: { status: { in: ["HIDDEN", "ACTIVE"] }, reports: { gt: 0 } },
      orderBy: [{ status: "desc" }, { reports: "desc" }],
      take: 50,
    });
    return reply.send({ ok: true, attachments: rows });
  });

  app.post(
    "/staff/attachments/:id/remove",
    {
      schema: { tags: ["chatMedia"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u: any = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false });
      const me: any = await prisma.user.findUnique({
        where: { id: u.id },
        select: { globalRole: true },
      });
      if (!isStaff(me?.globalRole)) return reply.code(403).send({ ok: false });
      const id = String((req as any).params?.id || "");
      const att = await prisma.chatAttachment.findUnique({ where: { id } });
      if (!att) return reply.code(404).send({ ok: false });
      // Once: a second click took another 500 and moved the ban.
      const gone = await prisma.chatAttachment.updateMany({
        where: { id, status: { not: "REMOVED" } },
        data: { status: "REMOVED" },
      });
      if (gone.count === 0) return reply.send({ ok: true, already: true });
      await answerReports(id, "ACTIONED", u.id);

      for (const rel of [att.url, att.thumbUrl]) {
        const f =
          String(rel || "")
            .split("/")
            .pop() || "";
        if (/^[a-f0-9]{20}(\.t)?\.webp$/.test(f)) {
          try {
            fs.unlinkSync(path.join(UP_DIR, f));
          } catch (e) {
            swallow(e);
          }
        }
      }
      if (att.phash) {
        await prisma.blockedImageHash
          .upsert({
            where: { phash: att.phash },
            create: { phash: att.phash, reason: `staff-removed ${id}` },
            update: {},
          })
          .catch(swallow);
      }
      const SLASH = 500;
      const until = new Date(Date.now() + 30 * 86400_000);
      await prisma.user
        .update({ where: { id: att.uploaderId }, data: { notoriety: { decrement: SLASH } } })
        .catch(swallow);
      // Never shortens a longer one.
      await prisma.user
        .updateMany({
          where: {
            id: att.uploaderId,
            OR: [{ mediaBannedUntil: null }, { mediaBannedUntil: { lt: until } }],
          },
          data: { mediaBannedUntil: until },
        })
        .catch(swallow);
      await prisma.notorietyEvent
        .create({
          data: { userId: att.uploaderId, action: "MEDIA_VIOLATION", points: -SLASH },
        })
        .catch(swallow);
      if (createNotification) {
        await createNotification({
          userId: att.uploaderId,
          type: "SYSTEM",
          title: "Upload removed",
          body: `Your upload broke house rules. −${SLASH} notoriety. Media privileges revoked for 30 days.`,
        }).catch(swallow);
      }
      return reply.send({ ok: true });
    },
  );

  // Nothing wrong with it: three reports hid a picture for good, with no way
  // back (hardening 2026-12-22).
  app.post(
    "/staff/attachments/:id/restore",
    { schema: { tags: ["chatMedia"], params: z.object({ id: z.string().min(1) }) } },
    async (req, reply) => {
      const u: any = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false });
      if (!(await staffNow(u.id))) return reply.code(403).send({ ok: false });
      const id = String((req as any).params?.id || "");
      const back = await prisma.chatAttachment.updateMany({
        where: { id, status: { in: ["HIDDEN", "ACTIVE"] } },
        data: { status: "ACTIVE", reports: 0 },
      });
      if (back.count === 0) return reply.code(404).send({ ok: false, error: "gone" });
      await answerReports(id, "DISMISSED", u.id);
      return reply.send({ ok: true });
    },
  );

  // Expiry sweep — free-tier images age out; DB rows + hashes are kept. One
  // hidden by reports waits for staff, up to ninety days.
  const sweep = async () => {
    try {
      const stale = await prisma.chatAttachment.findMany({
        where: {
          OR: [
            { status: "ACTIVE", expiresAt: { not: null, lt: new Date() } },
            {
              status: "HIDDEN",
              expiresAt: { not: null, lt: new Date(Date.now() - 90 * 86400_000) },
            },
          ],
        },
        take: 500,
      });
      for (const att of stale) {
        for (const rel of [att.url, att.thumbUrl]) {
          const f =
            String(rel || "")
              .split("/")
              .pop() || "";
          if (/^[a-f0-9]{20}(\.t)?\.webp$/.test(f)) {
            try {
              fs.unlinkSync(path.join(UP_DIR, f));
            } catch (e) {
              swallow(e);
            }
          }
        }
        await prisma.chatAttachment
          .update({ where: { id: att.id }, data: { status: "EXPIRED" } })
          .catch(swallow);
      }
      if (stale.length) log.log(`[media] expired ${stale.length} attachments`);
    } catch (e: any) {
      log.warn("[media] sweep error:", e?.message || e);
    }
  };
  // unref: these must not hold a test run (or a shutdown) open.
  setTimeout(sweep, 60_000).unref();
  setInterval(sweep, 12 * 3600_000).unref();
}
