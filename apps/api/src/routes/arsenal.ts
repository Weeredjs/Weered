// The Arsenal's routes (lib/arsenal.ts).
//
//   GET    /arsenal                       my files
//   POST   /arsenal                       { name, data: base64 }  add one
//   DELETE /arsenal/:id                   remove one of mine
//   GET    /arsenal/file/:id?roomId=      the file, to its owner or someone in the room it's on screen in
//   GET    /arsenal/screen?roomId=        what's on this room's screen, and whether the asker runs the room
//   POST   /arsenal/screen                { roomId, fileId | null }  put one of mine up, or take it down
import type { FastifyInstance } from "fastify";
import { log } from "../lib/logger";
import { takesFile } from "../lib/bigBody";
import { screenUpload } from "../lib/imageModeration";
import { rooms, isModOrOwner } from "../lib/roomState";
import { isOfficeFloor } from "../lib/officeFloors";
import {
  MAX_BYTES,
  fileById,
  filesOf,
  mayRead,
  readFileBytes,
  removeFile,
  saveFile,
  screenFrame,
  screenOf,
  setScreen,
  sniff,
} from "../lib/arsenal";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name?: string; guest?: boolean } | null;
};

const shown = (f: any) => ({ id: f.id, name: f.name, kind: f.kind, size: f.size, at: f.at });

export default async function arsenalRoutes(app: FastifyInstance, opts: Opts) {
  const member = (req: any) => {
    const u = opts.authFromHeader(req.headers.authorization);
    return u && !(u as any).guest && !(u as any).isGuest ? u : null;
  };
  const anyone = (req: any) => opts.authFromHeader(req.headers.authorization);
  const inRoom = (roomId: string, userId: string) => {
    const room: any = rooms.get(roomId);
    return room && room.users?.has(userId) ? room : null;
  };

  app.get("/arsenal", async (req, reply) => {
    const u = member(req);
    if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
    return reply.send({ ok: true, files: filesOf(u.id).map(shown) });
  });

  app.post(
    "/arsenal",
    {
      ...takesFile(Math.ceil(MAX_BYTES * 1.4) + 4096, member, "sign_in"),
      config: { rateLimit: { max: 30, timeWindow: "10 minutes" } },
    },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const raw = String(b.data || "").replace(/^data:[^;,]*;base64,/, "");
      let buf: Buffer = Buffer.from(raw, "base64");
      if (!buf.length) return reply.code(400).send({ ok: false, error: "empty" });
      let name = String(b.name || "");
      // A picture goes the way every member's picture goes (lib/imageModeration
      // screenUpload): the media ban, the removed-picture list, the screen, and
      // made again as webp, so no location or camera tags ride along. It was
      // kept as sent and shown to the room (hardening 2026-12-20).
      if (sniff(buf, name)?.kind === "image") {
        const m = await screenUpload(buf, { userId: u.id, maxDim: 2400, quality: 86 });
        if (!m.ok)
          return reply.code(m.code).send({ ok: false, error: m.error, message: m.message });
        buf = m.webp;
        name = name.replace(/\.[A-Za-z0-9]{1,5}$/, "") + ".webp";
      }
      const r = saveFile(u.id, name, buf);
      if (typeof r === "string") {
        const message =
          r === "too_big"
            ? "That file is over 15 MB."
            : r === "full"
              ? "Your Arsenal is full. Remove a file first."
              : r === "disk"
                ? "The Arsenal can't take new files right now. Try again later."
                : "PDFs, pictures (PNG, JPG, WebP), Excel (.xlsx) and CSV files only.";
        return reply.code(400).send({ ok: false, error: r, message });
      }
      log.info("[arsenal] added", { kind: r.kind, size: r.size });
      return reply.send({ ok: true, file: shown(r) });
    },
  );

  app.delete("/arsenal/:id", async (req, reply) => {
    const u = member(req);
    if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
    const ok = removeFile(u.id, String((req.params as any).id || ""));
    return reply.code(ok ? 200 : 404).send({ ok });
  });

  app.get(
    "/arsenal/file/:id",
    { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = anyone(req);
      const f = fileById(String((req.params as any).id || ""));
      const roomId = String((req.query as any)?.roomId || "").slice(0, 80);
      if (!u || !f || !mayRead(f, u.id, roomId))
        return reply.code(404).send({ ok: false, error: "not_found" });
      const bytes = readFileBytes(f);
      if (!bytes) return reply.code(404).send({ ok: false, error: "not_found" });
      reply.header("Content-Type", f.mime);
      reply.header(
        "Content-Disposition",
        `inline; filename="${f.name.replace(/[^\w .()-]/g, "_")}"`,
      );
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("Cache-Control", "private, no-store");
      return reply.send(bytes);
    },
  );

  app.get("/arsenal/screen", async (req, reply) => {
    const u = anyone(req);
    const roomId = String((req.query as any)?.roomId || "").slice(0, 80);
    const room = u ? inRoom(roomId, u.id) : null;
    if (!u || !room) return reply.send(screenFrame(roomId, null));
    return reply.send({ ...screenFrame(roomId, screenOf(roomId)), runs: isModOrOwner(room, u.id) });
  });

  app.post(
    "/arsenal/screen",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const roomId = String(b.roomId || "").slice(0, 80);
      const room = inRoom(roomId, u.id);
      if (!room)
        return reply
          .code(403)
          .send({ ok: false, error: "not_here", message: "Be in the room first." });
      if (!b.fileId) {
        const cur = screenOf(roomId);
        if (cur && cur.byId !== u.id && !isModOrOwner(room, u.id))
          return reply
            .code(403)
            .send({ ok: false, error: "role", message: "Only whoever put it up takes it down." });
        setScreen(roomId, null);
        return reply.send({ ok: true });
      }
      if (!isOfficeFloor(room.lobbyId))
        return reply.code(403).send({ ok: false, error: "not_a_floor" });
      const f = fileById(String(b.fileId));
      if (!f || f.ownerId !== u.id) return reply.code(404).send({ ok: false, error: "file" });
      setScreen(roomId, {
        fileId: f.id,
        name: f.name,
        kind: f.kind,
        byId: u.id,
        by: String(u.name || "Someone").slice(0, 60),
        at: Date.now(),
      });
      return reply.send({ ok: true, ...screenFrame(roomId, screenOf(roomId)) });
    },
  );
}
