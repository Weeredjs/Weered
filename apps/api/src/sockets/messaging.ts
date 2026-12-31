import { log, swallow } from "../lib/logger";
import { OPERATOR_FACE, chatAttachmentRef } from "../lib/roomState";
import { prisma } from "../lib/prisma";
import { randomUUID } from "crypto";
import { mayAct } from "../lib/roomGate";
import { takeAiBudget } from "../lib/aiBudget";
import { answerOperatorDm } from "../lib/operatorDm";
import { answerMention } from "../lib/lobbyHost";
import { everOfficeFloor, isOfficeFloor } from "../lib/officeFloors";
import { FATHOM_MODEL, FATHOM_USER, buildFathomPrompt, fathomQuestion } from "../lib/fathomAgent";
import { quick, saidBy, trimToSentence } from "../lib/shortAnswer";
import { isLobbyGuest } from "../lib/guestScope";
import { hideSpoilers } from "../lib/spoilers";
import { blockedEitherWay } from "../lib/blocks";
import { mentionReaches } from "../lib/mentionReach";
import { allowEvery } from "../lib/frameThrottle";
import { noAnswerLine, restingLine, type GetAI } from "../lib/ai";
import { alertPage, onSite, socketSite } from "../lib/messageSite";
import { lobbyRefuses } from "../lib/chatPolicy";
import { unsay, unsayInRoom } from "../lib/unsay";
import { getOperatorUserId, isLooking } from "../lib/notifications";
import { addToBacklog, unpinDeleted } from "../lib/roomBacklog";

// Chat WS handlers extracted from the index.ts main message handler:
// chat:pin/unpin/typing/send/edit/delete. Void async handler (dispatcher
// matches the "chat:" prefix + returns), so every bare return; is preserved
// verbatim -- including the callback-returns inside chat:send's nested async
// IIFEs (mention notifications + the @operator/ /ask LLM path). rooms is the
// live Map (in-memory room.msgs/pinned/modPolicy mutated through it).

// Room chat had no length cap: one 256KB socket frame became a stored message
// fanned out to every occupant (audit 2026-09-26). Crew and DM messages are cut
// at 2000; room chat allows more, and says so instead of silently truncating.
export const CHAT_BODY_MAX = 4000;

const CHAT_TOO_LONG = `Message too long: ${CHAT_BODY_MAX} characters at most.`;

// Your own message can be changed for this long (the site takes its Edit button
// away at the same moment). A refusal says why: a change that did nothing, with
// no word, was read as a broken button (2026-12-29).
const EDIT_MS = 15 * 60 * 1000;
const TOO_OLD = "A message can be edited for 15 minutes after it's sent.";
const GONE = "That message can't be changed any more.";
const NOT_SAVED = "That didn't save. Try again.";
const NOT_SENT = "That didn't send. Try again.";

type Opts = {
  normalizeRoomId: (input: string) => string;
  // Never creates a room: a message to an unknown id is dropped (audit 2026-09-26).
  loadExistingRoom: (roomId: string) => Promise<any | null>;
  rooms: Map<string, any>;
  send: (ws: any, msg: any) => void;
  broadcast: (room: any, msg: any) => void;
  isModOrOwner: (room: any, userId?: string, globalRole?: string) => boolean;
  checkUrlSpam: (body: string) => { ok: boolean; reason?: string };
  checkChatRateLimit: (userId: string) => { ok: boolean; reason?: string; retryInMs?: number };
  roleOf: (room: any, userId: string) => any;
  awardNotoriety: (userId: string, action: string) => Promise<number | null>;
  resolveMentions: (body: string, senderId: string) => Promise<Array<{ id: string }>>;
  createNotification: (opts: any) => Promise<any>;
  getAI: GetAI;
  buildOperatorSystemPrompt: (lobbyId: string) => string;
};

export async function handleChat(ws: any, msg: any, opts: Opts): Promise<void> {
  const {
    normalizeRoomId,
    loadExistingRoom,
    rooms,
    send,
    broadcast,
    isModOrOwner,
    checkUrlSpam,
    checkChatRateLimit,
    roleOf,
    awardNotoriety,
    resolveMentions,
    createNotification,
    getAI,
    buildOperatorSystemPrompt,
  } = opts;

  if (msg.type === "chat:pin" || msg.type === "chat:unpin") {
    if (!ws.user?.id || !ws.roomId) return;
    const room = rooms.get(ws.roomId);
    if (!room) return;
    if (!isModOrOwner(room, ws.user.id, ws.user.globalRole)) return;
    const msgId = String(msg.msgId || "");
    if (!msgId) return;
    // Message pins have their own field: room.pinned says whether the ROOM is
    // pinned, and sharing it broke both (2026-10-31).
    room.pinnedMsgs = room.pinnedMsgs || new Set<string>();
    if (msg.type === "chat:pin") {
      if (room.pinnedMsgs.size >= 10) {
        send(ws, { type: "chat:pin:error", reason: "Pinned limit is 10. Unpin one first." });
        return;
      }
      // One of this room's messages that is still there. Any id at all was
      // taken, and a made-up one held its place with nothing to show.
      const live = room.msgs.find((m: any) => m.id === msgId);
      const there = live
        ? !live.deletedAt
        : !!(await prisma.roomMessage
            .findFirst({
              where: { id: msgId, roomId: room.roomId, deletedAt: null },
              select: { id: true },
            })
            .catch(() => null));
      if (!there) {
        send(ws, { type: "chat:pin:error", reason: "That message isn't here any more." });
        return;
      }
      room.pinnedMsgs.add(msgId);
    } else {
      room.pinnedMsgs.delete(msgId);
    }
    // Saved on the message, so the pins outlive a restart (lib/roomState.ts loadRoom).
    void prisma.roomMessage
      .updateMany({
        where: { id: msgId, roomId: room.roomId },
        data: { pinnedAt: msg.type === "chat:pin" ? new Date() : null } as any,
      })
      .catch(swallow);
    broadcast(room, {
      type: "chat:pins",
      roomId: room.roomId,
      pinned: Array.from(room.pinnedMsgs),
    });
    return;
  }

  if (msg.type === "chat:typing") {
    if (!ws.user?.id || !ws.roomId) return;
    const room = rooms.get(ws.roomId);
    // Muted or locked out: no typing line either (lib/roomGate.ts).
    if (!room || !mayAct(room, ws.user, { chat: true })) return;
    // One typing line per person per room every 1.5 s: each goes to everyone in it.
    if (!allowEvery(`typing:${room.roomId}:${ws.user.id}`, 1500)) return;
    broadcast(room, {
      type: "chat:typing",
      roomId: room.roomId,
      user: { id: ws.user.id, name: ws.user.name },
    });
    return;
  }

  if (msg.type === "chat:send") {
    const roomId = normalizeRoomId(String(msg.roomId || ""));
    const body = String(msg.body || "").trim();
    const attachmentId = String(msg.attachmentId || "").slice(0, 40);
    if (!roomId || (!body && !attachmentId)) return;
    const room = await loadExistingRoom(roomId);
    if (!room) return;
    if (!room.users.has(ws.user.id)) return;
    if (room.banned.has(ws.user.id)) return;
    // Muted and locked used to drop the message without a word: the sender
    // saw it vanish and never knew why (2026-10-31).
    if (room.muted.has(ws.user.id)) {
      send(ws, { type: "chat:rejected", roomId, reason: "A moderator muted you here." });
      return;
    }
    if (room.chatLocked && !isModOrOwner(room, ws.user.id, ws.user.globalRole)) {
      send(ws, { type: "chat:rejected", roomId, reason: "Chat is locked by a moderator." });
      return;
    }
    // Slow mode: the panel's setting used to change nothing but its own label.
    const slow = !!room.slowSec && !isModOrOwner(room, ws.user.id, ws.user.globalRole);
    const tooSoon = () => {
      const last = room.lastSaid?.get(ws.user.id) || 0;
      const wait = slow ? room.slowSec * 1000 - (Date.now() - last) : 0;
      if (wait > 0)
        send(ws, {
          type: "chat:rejected",
          roomId,
          reason: `Slow mode is on: ${Math.ceil(wait / 1000)}s until you can post again.`,
        });
      return wait > 0;
    };
    if (tooSoon()) return;
    if (body.length > CHAT_BODY_MAX) {
      send(ws, { type: "chat:rejected", roomId, reason: CHAT_TOO_LONG });
      return;
    }
    const urlCheck = checkUrlSpam(body);
    if (!urlCheck.ok) {
      send(ws, { type: "chat:rejected", roomId, reason: urlCheck.reason });
      return;
    }
    const rate = checkChatRateLimit(ws.user.id);
    if (!rate.ok) {
      send(ws, { type: "chat:rejected", roomId, reason: rate.reason, retryInMs: rate.retryInMs });
      return;
    }
    const refusal = await lobbyRefuses(room, ws.user.id, body);
    if (refusal) {
      send(ws, { type: "chat:rejected", roomId, ...refusal });
      return;
    }
    let replyTo: any;
    const replyToId = typeof msg.replyToId === "string" ? msg.replyToId : "";
    if (replyToId) {
      const parent = room.msgs.find((x: any) => x.id === replyToId);
      if (parent && !parent.deletedAt) {
        replyTo = {
          id: parent.id,
          userId: parent.user.id,
          userName: parent.user.name,
          body: String(parent.body || "").slice(0, 120),
        };
      }
    }
    let attachment: any;
    if (attachmentId) {
      try {
        const att: any = await prisma.chatAttachment.findUnique({ where: { id: attachmentId } });
        if (
          att &&
          att.uploaderId === ws.user.id &&
          att.status === "ACTIVE" &&
          Date.now() - new Date(att.createdAt).getTime() < 15 * 60_000
        ) {
          attachment = chatAttachmentRef(att);
          if (!att.roomId)
            void prisma.chatAttachment
              .update({ where: { id: att.id }, data: { roomId: room.roomId } })
              .catch(swallow);
        }
      } catch (e) {
        swallow(e);
      }
      if (!attachment) {
        send(ws, { type: "chat:rejected", roomId, reason: "bad_attachment" });
        return;
      }
    }
    const u = room.users.get(ws.user.id);
    if (!u) return; // left while that was being looked up
    // The wait starts with a message that is posted: a refused one used to cost
    // it too. Asked again here, with nothing awaited between this and the post,
    // so several sent together can't all pass.
    if (tooSoon()) return;
    if (slow) {
      (room.lastSaid ||= new Map()).set(ws.user.id, Date.now());
      if (room.lastSaid.size > 2000) room.lastSaid.clear();
    }
    const m: any = {
      id: randomUUID(),
      user: {
        id: u.id,
        name: u.name,
        role: roleOf(room, u.id),
        avatarColor: u.avatarColor,
        avatar: u.avatar,
      },
      body,
      ts: Date.now(),
      replyTo,
      attachment,
    };
    addToBacklog(room, m);
    {
      void prisma.roomMessage
        .create({
          data: {
            id: m.id,
            roomId: room.roomId,
            userId: m.user.id,
            userName: m.user.name,
            body: m.body,
            ts: new Date(m.ts),
            replyToId: replyTo?.id ?? null,
            replyToUserId: replyTo?.userId ?? null,
            replyToUserName: replyTo?.userName ?? null,
            replyToBody: replyTo?.body ?? null,
            // Without it the picture lived only in memory, and a deploy or an
            // idle hour took it off the message.
            ...(attachment ? { attachmentId: attachment.id } : {}),
          } as any,
        })
        .catch(swallow);
    }
    broadcast(room, { type: "chat:new", roomId, msg: m });
    room.lastActiveAt = Date.now();
    awardNotoriety(ws.user.id, "CHAT_MESSAGE").catch(swallow);
    void (async () => {
      try {
        const mentioned = await resolveMentions(body, ws.user!.id);
        const roomPath = room.lobbyId ? `/lobby/${room.lobbyId}` : `/room/${room.roomId}`;
        for (const u of mentioned) {
          if (!(await mentionReaches(room.roomId, room, u.id))) continue;
          createNotification({
            userId: u.id,
            type: "MENTION",
            title: `${ws.user!.name} mentioned you in ${room.name || "a lobby"}`,
            body: hideSpoilers(body).slice(0, 120),
            actorId: ws.user!.id,
            actorName: ws.user!.name,
            actionUrl: roomPath,
            meta: { msgId: m.id },
            // Said on one site, told on that one: a line from a firm's room was
            // showing in the gaming site's bell and on its phone app.
            site: everOfficeFloor(room.lobbyId) ? "ra" : socketSite(ws),
          }).catch(swallow);
        }
      } catch (e) {
        swallow(e);
      }
    })();
    // The lobby's own host (lib/lobbyHost.ts) answers "@<its name>" in the
    // lobby's chat; a message it takes doesn't also summon the Operator.
    const hostTook =
      !!room.lobbyId &&
      room.roomId === room.lobbyId &&
      (await answerMention({
        lobbyId: room.lobbyId,
        user: ws.user as any,
        body,
        getAI,
        refuse: (reason) => send(ws, { type: "chat:rejected", roomId, reason }),
      }).catch(() => false));
    // Reply All's floors have Fathom, not the Operator (lib/fathomAgent.ts).
    const onFloor = isOfficeFloor(room.lobbyId);
    const fathomAsk = !hostTook && onFloor ? fathomQuestion(body) : null;
    if (fathomAsk) {
      const isGuest = !!(ws.user as any)?.guest;
      // The model first: a day it's resting costs nobody one of their questions.
      const ai = isGuest ? null : await getAI("ra");
      if (isGuest) {
        send(ws, { type: "chat:rejected", roomId, reason: "Sign in to ask Fathom." });
      } else if (!ai) {
        send(ws, { type: "chat:rejected", roomId, reason: restingLine("Fathom", "ra") });
      } else if (!takeAiBudget(ws.user!.id, "fathom")) {
        send(ws, {
          type: "chat:rejected",
          roomId,
          reason: "Fathom has answered all your questions for today. Try again tomorrow.",
        });
      } else {
        const noAnswer = () =>
          send(ws, { type: "chat:rejected", roomId, reason: noAnswerLine("Fathom") });
        void (async () => {
          try {
            const response = await ai.messages.create(
              {
                model: FATHOM_MODEL,
                max_tokens: 500,
                thinking: { type: "between_tools" },
                system: [
                  {
                    type: "text",
                    text: buildFathomPrompt(),
                    cache_control: { type: "ephemeral" },
                  },
                ],
                messages: [{ role: "user", content: fathomAsk.slice(0, 1500) }],
              },
              { timeout: 45_000, maxRetries: 0 },
            );
            const reply = trimToSentence(
              (response?.content || [])
                .filter((c: any) => c?.type === "text")
                .map((c: any) => String(c.text || ""))
                .join(""),
              response?.stop_reason === "max_tokens",
            );
            if (!reply) return noAnswer();
            const botMsg = {
              id: randomUUID(),
              user: { ...FATHOM_USER } as any,
              body: reply,
              ts: Date.now(),
            };
            addToBacklog(room, botMsg);
            void prisma.roomMessage
              .create({
                data: {
                  id: botMsg.id,
                  roomId: room.roomId,
                  userId: "operator",
                  userName: "Fathom",
                  body: botMsg.body,
                  ts: new Date(botMsg.ts),
                } as any,
              })
              .catch(swallow);
            broadcast(room, { type: "chat:new", roomId, msg: botMsg });
          } catch (e) {
            log.error("[fathom]", e);
            noAnswer();
          }
        })();
      }
      return;
    }
    if (
      !hostTook &&
      !onFloor &&
      (body.toLowerCase().includes("@operator") || body.toLowerCase().startsWith("/ask "))
    ) {
      const question = body
        .replaceAll(/@operator/gi, "")
        .replace(/^\/ask\s*/i, "")
        .trim();
      // Every question is a paid model call: guests never summon the Operator,
      // and each account has a daily allowance (audit 2026-09-27).
      const isGuest = !!(ws.user as any)?.guest;
      const asked = question.length > 0 && !isGuest;
      const ai = asked ? await getAI("weered") : null;
      const operatorAllowed = !!ai && takeAiBudget(ws.user!.id, "operator");
      if (asked && !ai) {
        send(ws, {
          type: "chat:rejected",
          roomId,
          reason: restingLine("The Operator", "weered"),
        });
      } else if (asked && !operatorAllowed) {
        send(ws, {
          type: "chat:rejected",
          roomId,
          reason: "The Operator has answered all your questions for today. Try again tomorrow.",
        });
      }
      if (operatorAllowed) {
        void (async () => {
          try {
            const response = await ai.messages.create({
              ...quick,
              max_tokens: 300,
              system: buildOperatorSystemPrompt(room.lobbyId || ""),
              messages: [{ role: "user", content: question }],
            });
            const reply = saidBy(response);
            if (!reply) {
              send(ws, {
                type: "chat:rejected",
                roomId,
                reason: noAnswerLine("The Operator"),
              });
            } else {
              const botMsg = {
                id: randomUUID(),
                user: {
                  id: "operator",
                  name: "The Operator",
                  role: "SYSTEM" as any,
                  ...OPERATOR_FACE,
                },
                body: reply,
                ts: Date.now(),
              };
              addToBacklog(room, botMsg);
              // Persisted like any other message. userId "operator" has no User
              // row behind it and RoomMessage.userId carries no foreign key, so
              // this is safe; the hydrate path in roomState rebuilds the shape.
              void prisma.roomMessage
                .create({
                  data: {
                    id: botMsg.id,
                    roomId: room.roomId,
                    userId: "operator",
                    userName: "The Operator",
                    body: botMsg.body,
                    ts: new Date(botMsg.ts),
                  } as any,
                })
                .catch(swallow);
              broadcast(room, { type: "chat:new", roomId, msg: botMsg });
            }
          } catch (e) {
            log.error("[operator]", e);
            send(ws, { type: "chat:rejected", roomId, reason: noAnswerLine("The Operator") });
          }
        })();
      }
    }
    return;
  }

  if (msg.type === "chat:edit") {
    const rId = normalizeRoomId(String(msg.roomId || ""));
    const msgId = String(msg.msgId || "");
    const newBody = String(msg.body || "").trim();
    if (!rId || !msgId || !newBody) return;
    const room = await loadExistingRoom(rId);
    if (!room) return;
    const no = (reason: string) => send(ws, { type: "chat:rejected", roomId: rId, reason });
    // Here, not banned, not muted, chat not locked (lib/roomGate.ts).
    if (!mayAct(room, ws.user, { chat: true })) return no("You can't change messages here now.");
    const target = room.msgs.find((m: any) => m.id === msgId);
    if (!target || target.deletedAt || target.user.id !== ws.user.id) return no(GONE);
    if (target.body === newBody) return;
    if (Date.now() - target.ts > EDIT_MS) return no(TOO_OLD);
    // An edit is broadcast to the whole room just like a send, so it gets the
    // same size cap and counts against the same rate limit (audit 2026-09-26:
    // 40 edits of ~200KB fanned out in 2.5s).
    if (newBody.length > CHAT_BODY_MAX) {
      send(ws, { type: "chat:rejected", roomId: rId, reason: CHAT_TOO_LONG });
      return;
    }
    const editRate = checkChatRateLimit(ws.user.id);
    if (!editRate.ok) {
      send(ws, {
        type: "chat:rejected",
        roomId: rId,
        reason: editRate.reason,
        retryInMs: editRate.retryInMs,
      });
      return;
    }
    // And the same rules as a new message: an edit was a way round them.
    const spam = checkUrlSpam(newBody);
    const refusal = spam.ok
      ? await lobbyRefuses(room, ws.user.id, newBody)
      : { reason: String(spam.reason) };
    if (refusal) {
      send(ws, { type: "chat:rejected", roomId: rId, ...refusal });
      return;
    }
    if (target.deletedAt) return; // while that was being looked up
    target.body = newBody;
    const editedAt = Date.now();
    target.editedAt = editedAt;
    {
      void prisma.roomMessage
        .update({
          where: { id: msgId },
          data: { body: newBody, editedAt: new Date(editedAt) },
        })
        .catch(swallow);
    }
    broadcast(room, { type: "chat:edited", roomId: rId, msgId, body: newBody, editedAt });
    return;
  }

  if (msg.type === "chat:delete") {
    const rId = normalizeRoomId(String(msg.roomId || ""));
    const msgId = String(msg.msgId || "");
    if (!rId || !msgId) return;
    const room = await loadExistingRoom(rId);
    if (!room) return;
    const target = room.msgs.find((m: any) => m.id === msgId);
    if (!target) return;
    if (target.deletedAt) return;
    const isSender = target.user.id === ws.user.id;
    const isMod = isModOrOwner(room, ws.user.id, ws.user.globalRole);
    if (!isSender && !isMod) return;
    const deletedAt = Date.now();
    target.deletedAt = deletedAt;
    target.body = "";
    {
      void prisma.roomMessage
        .update({
          where: { id: msgId },
          data: { body: "", deletedAt: new Date(deletedAt) },
        })
        .catch(swallow);
    }
    void unsayInRoom(room, target).catch(swallow);
    broadcast(room, { type: "chat:deleted", roomId: rId, msgId, deletedAt });
    void unpinDeleted(room, msgId);
    return;
  }
}

// Crew + direct-message WS handlers extracted from the index.ts main message
// handler: crew:send/edit/delete/react + dm:send/read/edit/delete/react. Void
// async handler (dispatched via the isCrewOrDm prefix check kept in index.ts, so
// the room-required preamble guard still exempts crew/dm). Self-resolving via
// ws.user; wss passed in (request-time, already assigned) for crew/dm fan-out.
export async function handleCrewDm(
  ws: any,
  msg: any,
  opts: {
    checkUrlSpam: (body: string) => { ok: boolean; reason?: string };
    checkChatRateLimit: (userId: string) => { ok: boolean; reason?: string; retryInMs?: number };
    createNotification: (opts: any) => Promise<any>;
    dmDeliver: (toUserId: string, payload: any, site?: string | null) => void;
    resolveMentions: (body: string, senderId: string) => Promise<Array<{ id: string }>>;
    resolveUserId: (raw: string) => Promise<string>;
    send: (ws: any, msg: any) => void;
    sendPush: (userId: string, data: any, site?: string | null) => Promise<any>;
    toggleReactionOnTarget: (
      targetType: any,
      targetId: string,
      userId: string,
      emoji: string,
    ) => Promise<any>;
    awardNotoriety: (userId: string, action: string) => Promise<number | null>;
    wss: any;
  },
): Promise<void> {
  const {
    checkUrlSpam,
    checkChatRateLimit,
    createNotification,
    dmDeliver,
    resolveMentions,
    resolveUserId,
    send,
    sendPush,
    toggleReactionOnTarget,
    awardNotoriety,
    wss,
  } = opts;

  if (msg.type === "crew:send") {
    const crewId = String(msg.crewId || "").trim();
    const body = String(msg.body || "")
      .trim()
      .slice(0, 2000);
    const fromId = ws.user?.id;
    if (!fromId || !crewId || !body) return;
    const clientId = String(msg.clientId || "") || undefined;
    const no = (reason: unknown, retryInMs?: number) =>
      send(ws, { type: "crew:rejected", crewId, clientId, reason, retryInMs });
    const urlCheck = checkUrlSpam(body);
    if (!urlCheck.ok) return no(urlCheck.reason);
    const rate = checkChatRateLimit(fromId);
    if (!rate.ok) return no(rate.reason, rate.retryInMs);

    try {
      const membership = await prisma.crewMember.findFirst({
        where: { crewId, userId: fromId },
      });
      if (!membership) return no("You're not in there any more.");

      let crewReplyData: any = {};
      const crewReplyToId = typeof msg.replyToId === "string" ? msg.replyToId : "";
      if (crewReplyToId) {
        const parent = await prisma.crewMessage.findUnique({ where: { id: crewReplyToId } });
        if (parent && !parent.deletedAt && parent.crewId === crewId) {
          crewReplyData = {
            replyToId: parent.id,
            replyToUserId: parent.userId,
            replyToUserName: parent.userName || "?",
            replyToBody: String(parent.body || "").slice(0, 120),
          };
        }
      }

      const message = await prisma.crewMessage.create({
        data: {
          crewId,
          userId: fromId,
          userName: ws.user?.name || "Unknown",
          body,
          ...crewReplyData,
        },
        select: {
          id: true,
          crewId: true,
          userId: true,
          userName: true,
          body: true,
          createdAt: true,
          replyToId: true,
          replyToUserId: true,
          replyToUserName: true,
          replyToBody: true,
        },
      });

      const members = await prisma.crewMember.findMany({
        where: { crewId },
        select: { userId: true },
      });

      const payload = {
        type: "crew:message",
        crewId,
        message: { ...message, createdAt: message.createdAt.toISOString() },
      };
      for (const sock of wss.clients) {
        const sockUser = sock.user;
        if (sockUser && members.some((m: any) => m.userId === sockUser.id)) {
          send(sock, payload);
        }
      }

      for (const m of members) {
        if (m.userId === fromId) continue;
        if (!isLooking(m.userId, "weered")) {
          sendPush(
            m.userId,
            {
              title: `Crew message from ${ws.user?.name}`,
              body: hideSpoilers(body).slice(0, 120),
              url: alertPage("weered", { dock: "crew" }),
              tag: `crew:${crewId}`,
            },
            "weered", // crews are Weered's
          ).catch(swallow);
        }
      }

      awardNotoriety(fromId, "CHAT_MESSAGE").catch(swallow);

      void (async () => {
        try {
          const mentioned = await resolveMentions(body, fromId);
          if (mentioned.length === 0) return;
          const memberRows = await prisma.crewMember.findMany({
            where: { crewId },
            select: { userId: true },
          });
          const memberSet = new Set<string>(memberRows.map((r: any) => r.userId));
          for (const u of mentioned) {
            if (!memberSet.has(u.id)) continue;
            createNotification({
              userId: u.id,
              type: "MENTION",
              title: `${ws.user?.name || "Someone"} mentioned you in crew chat`,
              body: hideSpoilers(body).slice(0, 120),
              actorId: fromId,
              actorName: ws.user?.name || undefined,
              actionUrl: "/home",
              meta: { crewId, msgId: message.id },
              site: "weered",
            }).catch(swallow);
          }
        } catch (e) {
          swallow(e);
        }
      })();
    } catch (e) {
      log.error("[crew:send]", e);
      no(NOT_SENT);
    }
    return;
  }

  if (msg.type === "crew:edit") {
    const msgId = String(msg.msgId || "");
    const newBody = String(msg.body || "")
      .trim()
      .slice(0, 2000);
    const meId = ws.user?.id;
    if (!msgId || !newBody || !meId) return;
    try {
      const no = (reason: unknown) => send(ws, { type: "crew:rejected", reason });
      const row = await prisma.crewMessage.findUnique({ where: { id: msgId } });
      if (!row || row.userId !== meId || row.deletedAt) return no(GONE);
      if (row.body === newBody) return;
      if (Date.now() - new Date(row.createdAt).getTime() > EDIT_MS) return no(TOO_OLD);
      // Still in the crew, and the same link and pace rules as a new message.
      const stillIn = await prisma.crewMember.findFirst({
        where: { crewId: row.crewId, userId: meId },
        select: { id: true },
      });
      if (!stillIn) return no(GONE);
      const spam = checkUrlSpam(newBody);
      if (!spam.ok) return no(spam.reason);
      const pace = checkChatRateLimit(meId);
      if (!pace.ok) return no(pace.reason);
      const editedAt = new Date();
      await prisma.crewMessage.update({ where: { id: msgId }, data: { body: newBody, editedAt } });
      const members = await prisma.crewMember.findMany({
        where: { crewId: row.crewId },
        select: { userId: true },
      });
      const memberIds = new Set(members.map((m: any) => m.userId));
      const payload = {
        type: "crew:edited",
        crewId: row.crewId,
        msgId,
        body: newBody,
        editedAt: editedAt.toISOString(),
      };
      for (const sock of wss.clients) {
        const sockUser = sock.user;
        if (sockUser && memberIds.has(sockUser.id)) send(sock, payload);
      }
    } catch (e) {
      log.error("[crew:edit]", e);
      send(ws, { type: "crew:rejected", reason: NOT_SAVED });
    }
    return;
  }

  if (msg.type === "crew:delete") {
    const msgId = String(msg.msgId || "");
    const meId = ws.user?.id;
    if (!msgId || !meId) return;
    try {
      const row = await prisma.crewMessage.findUnique({ where: { id: msgId } });
      if (!row) return;
      if (row.deletedAt) return;
      const membership = await prisma.crewMember.findFirst({
        where: { crewId: row.crewId, userId: meId },
      });
      const isMod = membership?.role === "LEADER" || membership?.role === "OFFICER";
      if (row.userId !== meId && !isMod) return;
      const deletedAt = new Date();
      await prisma.crewMessage.update({ where: { id: msgId }, data: { body: "", deletedAt } });
      await unsay("crewMessage", msgId, row.userId);
      const members = await prisma.crewMember.findMany({
        where: { crewId: row.crewId },
        select: { userId: true },
      });
      const memberIds = new Set(members.map((m: any) => m.userId));
      const payload = {
        type: "crew:deleted",
        crewId: row.crewId,
        msgId,
        deletedAt: deletedAt.toISOString(),
      };
      for (const sock of wss.clients) {
        const sockUser = sock.user;
        if (sockUser && memberIds.has(sockUser.id)) send(sock, payload);
      }
    } catch (e) {
      log.error("[crew:delete]", e);
    }
    return;
  }

  if (msg.type === "crew:react") {
    const msgId = String(msg.msgId || "");
    const emoji = String(msg.emoji || "")
      .trim()
      .slice(0, 12);
    const meId = ws.user?.id;
    if (!msgId || !emoji || !meId) return;
    try {
      const row = await prisma.crewMessage.findUnique({ where: { id: msgId } });
      if (!row) return;
      if (row.deletedAt) return;
      const membership = await prisma.crewMember.findFirst({
        where: { crewId: row.crewId, userId: meId },
      });
      if (!membership) return;
      const res = await toggleReactionOnTarget("CREW_MESSAGE", msgId, meId, emoji);
      if (!res.ok) {
        send(ws, { type: "reaction:rejected", msgId, reason: res.reason });
        return;
      }
      const members = await prisma.crewMember.findMany({
        where: { crewId: row.crewId },
        select: { userId: true },
      });
      const memberIds = new Set(members.map((m: any) => m.userId));
      const payload = {
        type: "crew:reaction",
        crewId: row.crewId,
        msgId,
        reactions: res.reactions,
      };
      for (const sock of wss.clients) {
        const sockUser = sock.user;
        if (sockUser && memberIds.has(sockUser.id)) send(sock, payload);
      }
    } catch (e) {
      log.error("[crew:react]", e);
    }
    return;
  }

  // A lobby's guest (routes/guestJoin.ts) talks in that lobby, and only there:
  // a throwaway name must not be a way to message anyone on Weered.
  if (String(msg.type || "").startsWith("dm:") && isLobbyGuest(ws.user)) {
    send(ws, { type: "dm:rejected", reason: "Guests talk in the lobby they were invited to." });
    return;
  }

  if (msg.type === "dm:send") {
    const rawToId = String(msg.toId || "").trim();
    const body = String(msg.body || "")
      .trim()
      .slice(0, 2000);
    const fromId = ws.user?.id;
    // The id this message has on the sender's screen until it gets its own.
    const clientId = typeof msg.clientId === "string" ? msg.clientId : "";
    const no = (reason: unknown, retryInMs?: number) =>
      send(ws, { type: "dm:rejected", clientId, reason, retryInMs });
    log.log(
      `[dm:send] fromId=${fromId || "(none)"} rawToId=${JSON.stringify(rawToId)} bodyLen=${body.length}`,
    );
    if (!fromId) return no("Session expired. Refresh the page.");
    if (!rawToId) return no("No recipient selected.");
    if (!body) return no("Empty message.");
    const urlCheck = checkUrlSpam(body);
    if (!urlCheck.ok) return no(urlCheck.reason);
    const rate = checkChatRateLimit(fromId);
    if (!rate.ok) return no(rate.reason, rate.retryInMs);
    const toId = await resolveUserId(rawToId);
    // A note to yourself sat in your own list as an unread message forever,
    // a 1 on the DMs button on every page (2026-11-10).
    if (toId === fromId) return no("You can't message yourself.");
    // The site this tab is on: the message stays there (lib/messageSite.ts).
    const site = socketSite(ws);
    if (site === "ra" && toId === (await getOperatorUserId().catch(() => "")))
      return no("The Operator answers on weered.ca.");
    try {
      const blocked = await prisma.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: fromId, blockedId: toId },
            { blockerId: toId, blockedId: fromId },
          ],
        },
        select: { blockerId: true },
      });
      if (blocked) {
        return no(
          blocked.blockerId === fromId
            ? "You've blocked this user. Unblock them in Settings to send messages."
            : "Message not delivered.",
        );
      }
    } catch (e) {
      swallow(e);
    }
    let dmReplyData: any = {};
    const dmReplyToId = typeof msg.replyToId === "string" ? msg.replyToId : "";
    if (dmReplyToId) {
      try {
        const parent = await prisma.directMessage.findUnique({ where: { id: dmReplyToId } });
        if (parent && !(parent as any).deletedAt) {
          const sameThread =
            (parent.fromId === fromId && parent.toId === toId) ||
            (parent.fromId === toId && parent.toId === fromId);
          if (sameThread) {
            const parentUser = await prisma.user.findUnique({
              where: { id: parent.fromId },
              select: { name: true },
            });
            dmReplyData = {
              replyToId: parent.id,
              replyToUserId: parent.fromId,
              replyToUserName: parentUser?.name || "?",
              replyToBody: String(parent.body || "").slice(0, 120),
            };
          }
        }
      } catch (e) {
        swallow(e);
      }
    }
    try {
      const dm = await prisma.directMessage.create({
        data: { fromId, toId, body, site, ...dmReplyData },
        select: {
          id: true,
          fromId: true,
          toId: true,
          body: true,
          createdAt: true,
          replyToId: true,
          replyToUserId: true,
          replyToUserName: true,
          replyToBody: true,
        } as any,
      });
      const payload = {
        type: "dm:message",
        message: { ...dm, createdAt: (dm as any).createdAt.toISOString() },
      };
      dmDeliver(toId, payload, site);
      // The sender's own pages learn its real id. They never did, so nothing
      // could be done to a message just sent: an edit, a delete, a reaction or
      // an answer to it named an id only that page knew (2026-12-29).
      dmDeliver(fromId, { type: "dm:sent", clientId, message: payload.message }, site);
      sendPush(
        toId,
        {
          title: `DM from ${ws.user?.name || "Someone"}`,
          body: hideSpoilers(body).slice(0, 120),
          url: alertPage(site, { dm: fromId }),
          tag: `dm:${fromId}`,
        },
        site,
      ).catch(swallow);
      createNotification({
        userId: toId,
        type: "DM_RECEIVED",
        title: `${ws.user?.name || "Someone"} sent you a message`,
        body: hideSpoilers(body).slice(0, 120),
        actorId: fromId,
        actorName: ws.user?.name || undefined,
        actionUrl: "/home",
        meta: { fromId, msgId: (dm as any).id },
        site,
        push: false, // sent above, under the sender's own tag
      }).catch(swallow);
      // A DM to The Operator gets an answer (a no-op for anyone else).
      void answerOperatorDm(fromId, toId, !!(ws.user as any)?.guest, site);
    } catch (e) {
      log.error("[dm:send]", e);
      no(NOT_SENT);
    }
    return;
  }

  if (msg.type === "dm:read") {
    const fromId = String(msg.fromId || "").trim();
    const toId = ws.user?.id;
    if (!fromId || !toId) return;
    try {
      await prisma.directMessage.updateMany({
        where: { fromId, toId, readAt: null, ...onSite(socketSite(ws)) },
        data: { readAt: new Date() },
      });
      send(ws, { type: "dm:read:ack", fromId });
    } catch (e) {
      log.error("[dm:read]", e);
    }
    return;
  }

  if (msg.type === "dm:edit") {
    const msgId = String(msg.msgId || "");
    const newBody = String(msg.body || "")
      .trim()
      .slice(0, 2000);
    const meId = ws.user?.id;
    if (!msgId || !newBody || !meId) return;
    const no = (reason: unknown, retryInMs?: number) =>
      send(ws, { type: "dm:rejected", reason, retryInMs });
    try {
      const dm = await prisma.directMessage.findUnique({ where: { id: msgId } });
      if (!dm || dm.fromId !== meId || (dm as any).deletedAt) return no(GONE);
      if (dm.body === newBody) return;
      if (Date.now() - new Date(dm.createdAt).getTime() > EDIT_MS) return no(TOO_OLD);
      // An edit is a new message to the reader: the same block, link and pace
      // rules as dm:send (fan-out audit, 2026-11-13: a blocked sender kept
      // rewriting their last message, live, on the blocker's screen).
      if (await blockedEitherWay(dm.fromId, dm.toId)) return no(GONE);
      const urlCheck = checkUrlSpam(newBody);
      if (!urlCheck.ok) return no(urlCheck.reason);
      const rate = checkChatRateLimit(meId);
      if (!rate.ok) return no(rate.reason, rate.retryInMs);
      const editedAt = new Date();
      await prisma.directMessage.update({
        where: { id: msgId },
        data: { body: newBody, editedAt },
      });
      const payload = {
        type: "dm:edited",
        msgId,
        fromId: dm.fromId,
        toId: dm.toId,
        body: newBody,
        editedAt: editedAt.toISOString(),
      };
      dmDeliver(dm.toId, payload, (dm as any).site);
      dmDeliver(dm.fromId, payload, (dm as any).site);
    } catch (e) {
      log.error("[dm:edit]", e);
      no(NOT_SAVED);
    }
    return;
  }

  if (msg.type === "dm:delete") {
    const msgId = String(msg.msgId || "");
    const meId = ws.user?.id;
    if (!msgId || !meId) return;
    try {
      const dm = await prisma.directMessage.findUnique({ where: { id: msgId } });
      if (dm?.fromId === meId && (dm as any).deletedAt) return; // already gone
      if (!dm || dm.fromId !== meId) {
        send(ws, { type: "dm:rejected", reason: GONE });
        return;
      }
      const deletedAt = new Date();
      await prisma.directMessage.update({
        where: { id: msgId },
        data: { body: "", deletedAt },
      });
      await unsay("directMessage", msgId, dm.fromId);
      const payload = {
        type: "dm:deleted",
        msgId,
        fromId: dm.fromId,
        toId: dm.toId,
        deletedAt: deletedAt.toISOString(),
      };
      dmDeliver(dm.toId, payload, (dm as any).site);
      dmDeliver(dm.fromId, payload, (dm as any).site);
    } catch (e) {
      log.error("[dm:delete]", e);
      send(ws, { type: "dm:rejected", reason: NOT_SAVED });
    }
    return;
  }

  if (msg.type === "dm:react") {
    const msgId = String(msg.msgId || "");
    const emoji = String(msg.emoji || "")
      .trim()
      .slice(0, 12);
    const meId = ws.user?.id;
    if (!msgId || !emoji || !meId) return;
    try {
      const dm = await prisma.directMessage.findUnique({ where: { id: msgId } });
      if (!dm) return;
      if ((dm as any).deletedAt) return;
      if (dm.fromId !== meId && dm.toId !== meId) return;
      if (await blockedEitherWay(dm.fromId, dm.toId)) return;
      const res = await toggleReactionOnTarget("DIRECT_MESSAGE", msgId, meId, emoji);
      if (!res.ok) {
        send(ws, { type: "reaction:rejected", msgId, reason: res.reason });
        return;
      }
      const payload = {
        type: "dm:reaction",
        msgId,
        fromId: dm.fromId,
        toId: dm.toId,
        reactions: res.reactions,
      };
      dmDeliver(dm.toId, payload, (dm as any).site);
      dmDeliver(dm.fromId, payload, (dm as any).site);
    } catch (e) {
      log.error("[dm:react]", e);
    }
    return;
  }
}

// Message-reaction WS handler (reaction:toggle) extracted from the index.ts
// main message handler. Self-resolving (own roomId via normalizeRoomId), so it
// stays a PRE-preamble dispatch. Non-lobby rooms persist reactions via the
// (FK-less) Reaction table; the lobby keeps them in-memory on the live room.msgs
// object. Void async handler -- every bare return; (incl. the >=20 distinct-emoji
// reaction:rejected guards) is preserved verbatim.
export async function handleReactionToggle(
  ws: any,
  msg: any,
  opts: {
    normalizeRoomId: (input: string) => string;
    loadExistingRoom: (roomId: string) => Promise<any | null>;
    send: (ws: any, msg: any) => void;
    broadcast: (room: any, msg: any) => void;
  },
): Promise<void> {
  const { normalizeRoomId, loadExistingRoom, send, broadcast } = opts;

  if (msg.type === "reaction:toggle") {
    const rId = normalizeRoomId(String(msg.roomId || ""));
    const msgId = String(msg.msgId || "");
    const emoji = String(msg.emoji || "")
      .trim()
      .slice(0, 12);
    if (!rId || !msgId || !emoji) return;
    const room = await loadExistingRoom(rId);
    if (!room) return;
    if (!mayAct(room, ws.user, { chat: true })) return;
    const target = room.msgs.find((m: any) => m.id === msgId);
    if (!target || target.deletedAt) return;

    {
      try {
        const existing = await prisma.reaction.findUnique({
          where: {
            targetType_targetId_userId_emoji: {
              targetType: "ROOM_MESSAGE",
              targetId: msgId,
              userId: ws.user.id,
              emoji,
            },
          },
        });
        if (existing) {
          await prisma.reaction.delete({ where: { id: existing.id } });
        } else {
          const distinctCount = await prisma.reaction.groupBy({
            by: ["emoji"],
            where: { targetType: "ROOM_MESSAGE", targetId: msgId },
          });
          if (distinctCount.length >= 20 && !distinctCount.find((d: any) => d.emoji === emoji)) {
            send(ws, {
              type: "reaction:rejected",
              roomId: rId,
              msgId,
              reason: "Too many different reactions on this message.",
            });
            return;
          }
          await prisma.reaction.create({
            data: { targetType: "ROOM_MESSAGE", targetId: msgId, userId: ws.user.id, emoji },
          });
        }
        const rows = await prisma.reaction.findMany({
          where: { targetType: "ROOM_MESSAGE", targetId: msgId },
          select: { emoji: true, userId: true },
        });
        const agg: Record<string, { count: number; users: string[] }> = {};
        for (const r of rows) {
          if (!agg[r.emoji]) agg[r.emoji] = { count: 0, users: [] };
          agg[r.emoji].count++;
          if (agg[r.emoji].users.length < 12) agg[r.emoji].users.push(r.userId);
        }
        const reactions = Object.entries(agg).map(([e, v]) => ({
          emoji: e,
          count: v.count,
          users: v.users,
        }));
        target.reactions = reactions;
        broadcast(room, { type: "reaction:changed", roomId: rId, msgId, reactions });
      } catch (e) {
        log.error("[reaction:toggle]", e);
      }
    }
    return;
  }
}
