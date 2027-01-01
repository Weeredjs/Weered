// Follow-up bookings in the ECEB office (lib/officeBooking.ts).
//
// - GET  /office/booking/slots       open times (anyone: it shows only when)
// - POST /office/booking             book one: the host, or a visitor seated
//                                    in the office or its waiting room
// - GET  /office/bookings            host: what's booked, the hours, the feed
// - DELETE /office/booking/:id       host: cancel (the client is told)
// - POST /office/booking/settings    host: hours, length, time away
// - GET  /office/calendar/:token     the feed Outlook subscribes to
// - GET/POST /office/booking/decide/:id   the host confirms a request, offers
//                                    other times, or says no (from the email's
//                                    link, or Bookings)
// - GET/POST /office/booking/offer/:id    the visitor takes a time offered
//
// Mail (its wording is settled: change it only with a yes). Until
// office@eastcoastemployeebenefits.com is set up, it goes out through Weered's
// signed sender under ECEB's name with a PUBLISH invite. With
// OFFICE_SMTP_HOST/USER/PASS and OFFICE_MAIL_FROM set on the server, it goes
// from ECEB's own domain through Websavers and the invite becomes a REQUEST (an
// Accept bar) with a matching CANCEL. Config only, no rebuild.
import { randomBytes, timingSafeEqual } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import type { FastifyInstance } from "fastify";
import { sendMail } from "../lib/email";
import { alertOffice } from "../lib/officeAlert";
import { swallow } from "../lib/logger";
import { capital, dayWord } from "../lib/floorCalendar";
import {
  active,
  book,
  confirmed,
  cleanSettings,
  firstName,
  icsCalendar,
  icsEvent,
  openSlots,
  readStore,
  timeText,
  whenPlain,
  writeStore,
  type Booking,
} from "../lib/officeBooking";
import { officeEmail, officeFirm, officePhone, ownerFirst, ownerName } from "../lib/owner";

const OFFICE_LINK = "https://office.eastcoastemployeebenefits.com";
const OFFICE_SHOWN = "office.eastcoastemployeebenefits.com";
const senderName = () => `${ownerName()} · ${officeFirm()}`;
/** The host's own inbox: requests, bookings, and where a client's reply goes. */
const hostInbox = () => process.env.OFFICE_BOOKING_TO || officeEmail();

type Opts = {
  authFromHeader: (h?: string) => any;
  officeHostFromReq: (req: any) => Promise<{ id: string; name: string; office: string } | null>;
};

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// --- The sender -------------------------------------------------------------

/** ECEB's own mailbox, when the server has it (OFFICE_SMTP_*); else null. */
let officeTransport: Transporter | null | undefined;
function officeSmtp() {
  if (officeTransport !== undefined) return officeTransport;
  const host = process.env.OFFICE_SMTP_HOST;
  const user = process.env.OFFICE_SMTP_USER;
  const pass = process.env.OFFICE_SMTP_PASS;
  const from = process.env.OFFICE_MAIL_FROM;
  if (!host || !user || !pass || !from) return (officeTransport = null);
  const port = Number(process.env.OFFICE_SMTP_PORT || 465);
  officeTransport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  return officeTransport;
}
const officeAddress = () => process.env.OFFICE_MAIL_FROM || "";
/** ECEB's own domain is sending: invites can carry an organizer and an Accept bar. */
const ownDomain = () => !!officeSmtp();

type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo: string;
  fromName?: string;
  ics?: { content: string; method: "PUBLISH" | "REQUEST" | "CANCEL" };
};

async function send(m: Mail) {
  const t = officeSmtp();
  const attachments = m.ics
    ? [
        {
          filename: "invite.ics",
          content: m.ics.content,
          contentType: `text/calendar; charset=utf-8; method=${m.ics.method}`,
        },
      ]
    : undefined;
  if (t) {
    try {
      await t.sendMail({
        from: `"${m.fromName || senderName()}" <${officeAddress()}>`,
        to: m.to,
        replyTo: m.replyTo,
        subject: m.subject,
        html: m.html,
        text: m.text,
        ...(m.ics ? { icalEvent: { method: m.ics.method, content: m.ics.content } } : {}),
      });
      return;
    } catch (e) {
      swallow(e); // fall through to Weered's sender rather than lose the mail
    }
  }
  await sendMail({
    to: m.to,
    fromName: m.fromName || senderName(),
    replyTo: m.replyTo,
    subject: m.subject,
    html: m.html,
    text: m.text,
    ...(attachments ? { attachments } : {}),
  }).catch(swallow);
}

// --- The invite --------------------------------------------------------------

const clientEvent = (b: Booking, sequence = 0) =>
  icsEvent(b, {
    summary: `${ownerName()}, ${officeFirm()}`,
    description: `When it's time, come to the office: ${OFFICE_LINK}\nNo app, no sign-in.\n\nNeed a different time? Reply to the email or call ${officePhone()}.`,
    location: OFFICE_LINK,
    sequence,
    ...(ownDomain()
      ? {
          organizer: { name: ownerName(), email: officeAddress() },
          attendee: { name: b.name, email: b.email },
        }
      : {}),
  });
const hostEvent = (b: Booking) =>
  icsEvent(b, {
    summary: b.status === "pending" ? `Request (not confirmed): ${b.name}` : `Follow-up: ${b.name}`,
    description: `${b.name} <${b.email}>${b.note ? `\n\n${b.note}` : ""}\n\nThe office: ${OFFICE_LINK}`,
    location: OFFICE_LINK,
  });

// --- The words ---------------------------------------------------------------

const signText = () => `${ownerName()}\n${officeFirm()}\n${officePhone()} · Halifax, Nova Scotia`;
const officeA = `<a href="${OFFICE_LINK}" style="color:#a8843f">${OFFICE_SHOWN}</a>`;

/** ECEB's cream and navy: a letter, not Weered's game look. */
const mailHtml = (paras: string[]) =>
  `<!DOCTYPE html><html><body style="margin:0;background:#f4f1ea;font-family:Georgia,serif;color:#1b2a3d;padding:32px 16px">
  <table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e3dccb;border-radius:6px;padding:28px">
  <tr><td>
  <div style="font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#a8843f;margin-bottom:18px">${esc(officeFirm())}</div>
  <div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;color:#2b3a4c">${paras.map((p) => `<p style="margin:0 0 14px">${p}</p>`).join("")}</div>
  <div style="margin-top:22px;padding-top:14px;border-top:1px solid #eee5d3;font-family:system-ui,sans-serif;font-size:13px;line-height:1.5;color:#5b6876">${esc(ownerName())}<br>${esc(officeFirm())}<br>${esc(officePhone())} · Halifax, Nova Scotia</div>
  </td></tr></table></body></html>`;

async function mailBooked(b: Booking) {
  const when = whenPlain(b.start);
  const first = firstName(b.name);
  await send({
    to: b.email,
    replyTo: hostInbox(),
    subject: `Booked: ${when} Atlantic`,
    html: mailHtml([
      `Hi ${esc(first)},`,
      `We're booked for <b>${esc(when)} Atlantic</b>.`,
      `When it's time, come to the office: ${officeA}. No app, no sign-in.`,
      `The invite is attached for your calendar.`,
      `Need a different time? Reply to this email or call me at ${officePhone()}.`,
      esc(ownerFirst()),
    ]),
    text: `Hi ${first},\n\nWe're booked for ${when} Atlantic.\n\nWhen it's time, come to the office: ${OFFICE_SHOWN}. No app, no sign-in.\n\nThe invite is attached for your calendar.\n\nNeed a different time? Reply to this email or call me at ${officePhone()}.\n\n${ownerFirst()}\n\n${signText()}`,
    ics: ownDomain()
      ? {
          method: "REQUEST",
          content: icsCalendar([clientEvent(b)], officeFirm(), "REQUEST"),
        }
      : {
          method: "PUBLISH",
          content: icsCalendar([clientEvent(b)], officeFirm(), "PUBLISH"),
        },
  });
  const who = b.by === "host" ? "you" : "them";
  await send({
    to: hostInbox(),
    fromName: "The office",
    replyTo: b.email,
    subject: `[office] Booked: ${b.name}, ${when}`,
    html: `<p>${esc(b.name)} (${esc(b.email)}) booked ${esc(when)} Atlantic. Booked by ${who}.</p>${b.note ? `<p>${esc(b.note)}</p>` : ""}<p>It's on your office calendar. Reply to write to them.</p>`,
    text: `${b.name} (${b.email}) booked ${when} Atlantic. Booked by ${who}.${b.note ? `\n\n${b.note}` : ""}\n\nIt's on your office calendar. Reply to write to them.`,
    ics: {
      method: "PUBLISH",
      content: icsCalendar([hostEvent(b)], "Office follow-ups", "PUBLISH"),
    },
  });
}

async function mailCancelled(b: Booking) {
  const when = whenPlain(b.start);
  const first = firstName(b.name);
  const own = ownDomain();
  const calLine = own
    ? "Your calendar updates on its own."
    : "Please delete the old invite from your calendar.";
  await send({
    to: b.email,
    replyTo: hostInbox(),
    subject: `Cancelled: ${when}`,
    html: mailHtml([
      `Hi ${esc(first)},`,
      `I have to cancel our time on ${esc(when)}. Sorry for the shuffle.`,
      `Reply with a time that suits you, or pick a new one at ${officeA}.`,
      calLine,
      esc(ownerFirst()),
    ]),
    text: `Hi ${first},\n\nI have to cancel our time on ${when}. Sorry for the shuffle.\n\nReply with a time that suits you, or pick a new one at ${OFFICE_SHOWN}.\n\n${calLine}\n\n${ownerFirst()}\n\n${signText()}`,
    ...(own
      ? {
          ics: {
            method: "CANCEL" as const,
            content: icsCalendar([clientEvent(b, 1)], officeFirm(), "CANCEL"),
          },
        }
      : {}),
  });
}

async function mailReminder(b: Booking) {
  const time = timeText(b.start);
  const day = dayWord(b.start);
  const first = firstName(b.name);
  await send({
    to: b.email,
    replyTo: hostInbox(),
    subject: `${capital(day)} at ${time} Atlantic`,
    html: mailHtml([
      `Hi ${esc(first)},`,
      `A reminder: we meet ${day} at <b>${esc(time)} Atlantic</b>.`,
      `When it's time, come to the office: ${officeA}.`,
      `Can't make it? Reply to this email or call ${officePhone()}.`,
      esc(ownerFirst()),
    ]),
    text: `Hi ${first},\n\nA reminder: we meet ${day} at ${time} Atlantic.\n\nWhen it's time, come to the office: ${OFFICE_SHOWN}.\n\nCan't make it? Reply to this email or call ${officePhone()}.\n\n${ownerFirst()}\n\n${signText()}`,
  });
}

// --- Confirm first (2026-12-10) ----------------------------------------------
// The page only knows the hours are open, not whether the host is free. With
// confirmFirst on, a visitor's booking is a request: they're told it's asked
// for, the host gets one link to confirm it, offer other times, or say no, and
// only a confirmed booking gets the invite.

const decideLink = (b: Booking) =>
  `${OFFICE_LINK}/api/office/booking/decide/${encodeURIComponent(b.id)}?k=${encodeURIComponent(b.decideKey || "")}`;
const offerLink = (b: Booking, start: string) =>
  `${OFFICE_LINK}/api/office/booking/offer/${encodeURIComponent(b.id)}?k=${encodeURIComponent(b.offerKey || "")}&start=${encodeURIComponent(start)}`;

async function mailRequested(b: Booking) {
  const when = whenPlain(b.start);
  const first = firstName(b.name);
  await send({
    to: b.email,
    replyTo: hostInbox(),
    subject: `Requested: ${when} Atlantic`,
    html: mailHtml([
      `Hi ${esc(first)},`,
      `Thanks. You've asked for <b>${esc(when)} Atlantic</b>.`,
      `I'll confirm by email shortly, and the calendar invite comes with it.`,
      `Need a different time? Reply to this email or call me at ${officePhone()}.`,
      esc(ownerFirst()),
    ]),
    text: `Hi ${first},\n\nThanks. You've asked for ${when} Atlantic.\n\nI'll confirm by email shortly, and the calendar invite comes with it.\n\nNeed a different time? Reply to this email or call me at ${officePhone()}.\n\n${ownerFirst()}\n\n${signText()}`,
  });
  const link = decideLink(b);
  await send({
    to: hostInbox(),
    fromName: "The office",
    replyTo: b.email,
    subject: `[office] Confirm? ${b.name}, ${when}`,
    html: `<p>${esc(b.name)} (${esc(b.email)}) asked for <b>${esc(when)} Atlantic</b>.</p>${b.note ? `<p>${esc(b.note)}</p>` : ""}<p><a href="${esc(link)}" style="display:inline-block;padding:10px 16px;background:#0c2140;color:#fff;text-decoration:none;font-weight:700">Confirm, offer other times, or say you can't</a></p><p>They've been told it's requested and that you'll confirm. The time is held for them until you answer. Reply to write to them.</p>`,
    text: `${b.name} (${b.email}) asked for ${when} Atlantic.${b.note ? `\n\n${b.note}` : ""}\n\nConfirm, offer other times, or say you can't:\n${link}\n\nThey've been told it's requested and that you'll confirm. The time is held for them until you answer.`,
  });
}

async function mailOffered(b: Booking, note: string) {
  const when = whenPlain(b.start);
  const first = firstName(b.name);
  const times = b.offered || [];
  const list = times
    .map(
      (t) =>
        `<a href="${esc(offerLink(b, t))}" style="color:#a8843f;font-weight:700">${esc(whenPlain(t))} Atlantic</a>`,
    )
    .join("<br>");
  await send({
    to: b.email,
    replyTo: hostInbox(),
    subject: `Another time? (instead of ${when})`,
    html: mailHtml([
      `Hi ${esc(first)},`,
      `I can't do ${esc(when)}. Could one of these work instead?`,
      list,
      ...(note ? [esc(note)] : []),
      `Pick one and it's booked; the invite comes straight away. Or reply with a time that suits you.`,
      esc(ownerFirst()),
    ]),
    text: `Hi ${first},\n\nI can't do ${when}. Could one of these work instead?\n\n${times.map((t) => `${whenPlain(t)} Atlantic: ${offerLink(b, t)}`).join("\n")}\n\n${note ? note + "\n\n" : ""}Pick one and it's booked; the invite comes straight away. Or reply with a time that suits you.\n\n${ownerFirst()}\n\n${signText()}`,
  });
}

async function mailDeclined(b: Booking, note: string) {
  const when = whenPlain(b.start);
  const first = firstName(b.name);
  await send({
    to: b.email,
    replyTo: hostInbox(),
    subject: `About ${when}`,
    html: mailHtml([
      `Hi ${esc(first)},`,
      `I'm sorry, I can't make ${esc(when)}.`,
      ...(note ? [esc(note)] : []),
      `Pick another time at ${officeA}, or reply and we'll find one.`,
      esc(ownerFirst()),
    ]),
    text: `Hi ${first},\n\nI'm sorry, I can't make ${when}.\n\n${note ? note + "\n\n" : ""}Pick another time at ${OFFICE_SHOWN}, or reply and we'll find one.\n\n${ownerFirst()}\n\n${signText()}`,
  });
}

async function mailNudge(b: Booking) {
  const when = whenPlain(b.start);
  const link = decideLink(b);
  await send({
    to: hostInbox(),
    fromName: "The office",
    replyTo: b.email,
    subject: `[office] Still waiting: ${b.name}, ${when}`,
    html: `<p>${esc(b.name)} is still waiting to hear about <b>${esc(when)} Atlantic</b>.</p><p><a href="${esc(link)}">Confirm, offer other times, or say you can't</a></p>`,
    text: `${b.name} is still waiting to hear about ${when} Atlantic.\n\n${link}`,
  });
}

const sameKey = (a: string, b?: string) => {
  if (!b) return false;
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

/** A plain page for the one-click links, in ECEB's letter look. Its script
 *  posts back to the same address; nothing on the page acts on opening it, so
 *  a mail scanner that opens the link changes nothing. */
function pageHtml(title: string, body: string, script = ""): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>
body{margin:0;background:#f4f1ea;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#1b2a3d;padding:28px 14px}
.card{max-width:600px;margin:0 auto;background:#fff;border:1px solid #e3dccb;border-radius:4px;padding:24px}
.k{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#a8843f;margin-bottom:14px}
h1{font-family:Georgia,serif;font-size:22px;margin:0 0 10px}
p{line-height:1.55;margin:0 0 12px;color:#2b3a4c}
.muted{color:#5b6876;font-size:13.5px}
button{font:inherit;font-weight:700;cursor:pointer;padding:10px 16px;border-radius:3px;border:1px solid #0c2140;background:#0c2140;color:#fff}
button.q{background:#fff;color:#0c2140}
button:disabled{opacity:.5;cursor:default}
.sec{margin-top:20px;padding-top:16px;border-top:1px solid #eee5d3}
.day{font-weight:700;font-size:13px;margin:10px 0 6px}
.slots{display:flex;flex-wrap:wrap;gap:6px}
.slots label{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid #d9d1bf;border-radius:3px;font-size:13.5px;cursor:pointer}
.slots input:checked+span{font-weight:700}
textarea{width:100%;box-sizing:border-box;min-height:64px;font:inherit;padding:8px;border:1px solid #d9d1bf;border-radius:3px}
.done{padding:14px;background:#f1f7ef;border:1px solid #cfe3c8;border-radius:3px}
</style></head><body><div class="card"><div class="k">${esc(officeFirm())}</div>${body}</div>${script ? `<script>${script}</script>` : ""}</body></html>`;
}

const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function sendPage(reply: any, code: number, html: string) {
  reply
    .code(code)
    .header("Content-Type", "text/html; charset=utf-8")
    .header("Cache-Control", "no-store")
    .header("Referrer-Policy", "no-referrer")
    .header("X-Robots-Tag", "noindex")
    .header("Content-Security-Policy", PAGE_CSP);
  return reply.send(html);
}

/** The script behind the pages' buttons: post the choice, show the answer. */
const POST_SCRIPT = (key: string) => `
const K=${JSON.stringify(key)};
async function go(body,btn){
  document.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{
    const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({k:K},body))});
    const j=await r.json().catch(()=>({}));
    const m=document.getElementById('main');
    m.innerHTML='';const d=document.createElement('div');d.className='done';d.textContent=j.message||'Something went wrong. Try again, or reply to the email.';m.appendChild(d);
  }catch(e){document.querySelectorAll('button').forEach(b=>b.disabled=false);alert('Could not reach the office. Try again.');}
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-do]');if(!b)return;
  const act=b.getAttribute('data-do');
  if(act==='suggest'){
    const times=[...document.querySelectorAll('input[name=t]:checked')].map(i=>i.value);
    if(!times.length){alert('Tick one to three times first.');return;}
    go({do:'suggest',times,note:document.getElementById('sn').value},b);
  }else if(act==='decline'){
    go({do:'decline',note:document.getElementById('dn').value},b);
  }else go({do:act,start:b.getAttribute('data-start')||undefined},b);
});
document.addEventListener('change',e=>{
  if(e.target.name!=='t')return;
  const on=document.querySelectorAll('input[name=t]:checked');
  if(on.length>3)e.target.checked=false;
});
document.querySelectorAll('[data-local]').forEach(el=>{
  try{const tz=Intl.DateTimeFormat().resolvedOptions().timeZone;if(!tz||tz==='America/Halifax')return;
  const t=new Intl.DateTimeFormat('en-CA',{timeZone:tz,weekday:'long',hour:'numeric',minute:'2-digit'}).format(new Date(el.getAttribute('data-local')));
  el.textContent=' ('+t+' your time)';}catch(e){}
});`;

/** Bookings made without the host in a day, at most (the public page's
 *  ceiling). */
const PUBLIC_PER_DAY = 25;

export default async function officeBookingRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader, officeHostFromReq } = opts;

  /** A visitor in the office or its waiting room (a guest pass for the ECEB office). */
  const visitorOf = (req: any) => {
    const u: any = authFromHeader((req.headers as any).authorization);
    return u?.guest && String(u.scope?.office || "").startsWith("mtg-eceb") ? u : null;
  };

  app.get("/office/booking/slots", async (_req, reply) => {
    reply.header("Cache-Control", "no-store");
    const store = readStore();
    return reply.send({
      ok: true,
      slotMin: store.settings.slotMin,
      tz: "America/Halifax",
      slots: openSlots(store),
    });
  });

  app.post(
    "/office/booking",
    { config: { rateLimit: { max: 6, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const host = await officeHostFromReq(req);
      const visitor = host ? null : visitorOf(req);
      const body: any = req.body || {};
      const store = readStore();
      // Anyone may book from the public page (app/foyer/book, 2026-11-16).
      // Guards: the per-address rate limit above, two upcoming per email
      // (book()), a field only a bot fills, and a ceiling on public bookings
      // a day so nobody can use it to mail strangers in bulk.
      if (!host && !visitor) {
        if (typeof body.website === "string" && body.website.trim())
          return reply.code(400).send({ ok: false, error: "rejected" });
        const day = Date.now() - 86400_000;
        const today = store.bookings.filter(
          (b) => b.by === "visitor" && Date.parse(b.createdAt) > day,
        ).length;
        if (today >= PUBLIC_PER_DAY)
          return reply.code(429).send({ ok: false, error: "calendar_full" });
      }
      const r = book(store, {
        start: body.start,
        name: body.name,
        email: body.email,
        note: body.note,
        by: host ? "host" : "visitor",
      });
      if (!r.ok) return reply.code(409).send(r);
      writeStore(store);
      const pending = r.booking.status === "pending";
      void (pending ? mailRequested(r.booking) : mailBooked(r.booking));
      if (!host)
        void alertOffice("booking", r.booking.id, {
          title: pending
            ? `${r.booking.name} asked for ${whenPlain(r.booking.start)}`
            : `${r.booking.name} booked ${whenPlain(r.booking.start)}`,
          body: pending
            ? "Atlantic time. Confirm it, offer other times, or say you can't: from your email or your Bookings."
            : "Atlantic time. It's on your office calendar.",
        });
      return reply.send({
        ok: true,
        pending,
        booking: { start: r.booking.start, end: r.booking.end },
      });
    },
  );

  app.get("/office/bookings", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!(await officeHostFromReq(req)))
      return reply.code(403).send({ ok: false, error: "host_only" });
    const store = readStore();
    const now = Date.now();
    return reply.send({
      ok: true,
      bookings: store.bookings
        .filter((b) => active(b) && Date.parse(b.end) > now - 3600_000)
        .sort((a, b) => a.start.localeCompare(b.start))
        .map((b) => ({
          id: b.id,
          start: b.start,
          end: b.end,
          name: b.name,
          email: b.email,
          note: b.note,
          by: b.by,
          pending: b.status === "pending",
          // The host's own link for offering other times, for a request.
          ...(b.status === "pending" ? { decide: decideLink(b) } : {}),
        })),
      settings: { ...store.settings, feedKey: undefined },
      feed: `${OFFICE_LINK}/api/office/calendar/${store.settings.feedKey}.ics`,
    });
  });

  app.delete("/office/booking/:id", async (req, reply) => {
    if (!(await officeHostFromReq(req)))
      return reply.code(403).send({ ok: false, error: "host_only" });
    const id = String((req.params as any).id || "");
    const store = readStore();
    const b = store.bookings.find((x) => x.id === id && active(x));
    if (!b) return reply.code(404).send({ ok: false, error: "not_found" });
    b.cancelledAt = new Date().toISOString();
    writeStore(store);
    if (Date.parse(b.start) > Date.now()) void mailCancelled(b);
    return reply.send({ ok: true });
  });

  app.post("/office/booking/settings", async (req, reply) => {
    if (!(await officeHostFromReq(req)))
      return reply.code(403).send({ ok: false, error: "host_only" });
    const store = readStore();
    const body: any = req.body || {};
    store.settings = cleanSettings(body, store.settings);
    if (body.newFeedKey === true) store.settings.feedKey = readStoreKey();
    writeStore(store);
    return reply.send({
      ok: true,
      settings: { ...store.settings, feedKey: undefined },
      feed: `${OFFICE_LINK}/api/office/calendar/${store.settings.feedKey}.ics`,
    });
  });

  // --- Confirm first: the host's one link, and the visitor's offered times ---

  /** The host acting on a request: by the link's key, or signed in. */
  const decide = async (
    b: Booking,
    act: string,
    times: unknown,
    noteRaw: unknown,
  ): Promise<string> => {
    const first = firstName(b.name);
    const when = whenPlain(b.start);
    const note = String(noteRaw || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 400);
    // As it stands now, not as it was read before the host was looked up: two
    // quick presses both went through and the client got two invites.
    const store = readStore();
    const live = store.bookings.find((x) => x.id === b.id);
    if (!live) return "That request isn't on the calendar any more.";
    if (live.status !== "pending" || live.cancelledAt)
      return live.cancelledAt
        ? `Already done: ${first}'s request for ${when} was answered.`
        : `Already confirmed: ${first} has ${when}.`;
    const now = new Date().toISOString();
    if (act === "confirm") {
      delete live.status;
      live.confirmedAt = now;
      writeStore(store);
      void mailBooked(live);
      return `Confirmed. ${first} has the invite for ${when} Atlantic.`;
    }
    if (act === "decline") {
      delete live.status;
      live.declinedAt = now;
      live.cancelledAt = now;
      writeStore(store);
      void mailDeclined(live, note);
      return `Done. ${first} knows you can't make ${when}, and the time is open again.`;
    }
    if (act === "suggest") {
      const open = new Set(openSlots(store));
      const picked = (Array.isArray(times) ? times : [])
        .map((t) => String(t))
        .filter((t) => open.has(t))
        .slice(0, 3);
      if (!picked.length) return "Those times aren't open any more. Pick again.";
      delete live.status;
      live.declinedAt = now;
      live.cancelledAt = now;
      live.offered = picked.sort((a, b) => a.localeCompare(b));
      live.offerKey = randomBytes(18).toString("base64url");
      writeStore(store);
      void mailOffered(live, note);
      return `Sent. ${first} can pick one of those, and it books straight away.`;
    }
    return "Pick confirm, other times, or can't make it.";
  };

  app.get("/office/booking/decide/:id", async (req, reply) => {
    const id = String((req.params as any).id || "");
    const k = String((req.query as any)?.k || "");
    const store = readStore();
    const b = store.bookings.find((x) => x.id === id);
    if (!b || !sameKey(k, b.decideKey))
      return sendPage(
        reply,
        404,
        pageHtml(
          "Not found",
          `<h1>That link doesn't work</h1><p>It may be old. Your Bookings in the office have every request.</p>`,
        ),
      );
    const when = whenPlain(b.start);
    const first = firstName(b.name);
    if (b.status !== "pending" || b.cancelledAt) {
      const what = b.cancelledAt ? "answered" : "confirmed";
      return sendPage(
        reply,
        200,
        pageHtml(
          "Already done",
          `<h1>Already ${what}</h1><p>${esc(b.name)}, ${esc(when)} Atlantic.</p>`,
        ),
      );
    }
    // Other times to offer: the next open ones, a day at a time.
    const slots = openSlots(store).slice(0, 60);
    const byDay = new Map<string, string[]>();
    for (const t of slots) {
      const d = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Halifax",
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(new Date(t));
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d)!.push(t);
    }
    const days = [...byDay.entries()].slice(0, 6);
    const grid = days.length
      ? days
          .map(
            ([d, ts]) =>
              `<div class="day">${esc(d)}</div><div class="slots">${ts
                .map(
                  (t) =>
                    `<label><input type="checkbox" name="t" value="${esc(t)}"><span>${esc(timeText(t))}</span></label>`,
                )
                .join("")}</div>`,
          )
          .join("")
      : `<p class="muted">No other open times in the next while. Open more hours in your Bookings, or say you can't and they can reply.</p>`;
    const body = `<div id="main">
<h1>${esc(b.name)} asked for ${esc(when)} Atlantic</h1>
<p class="muted">${esc(b.email)}${b.note ? ` · ${esc(b.note)}` : ""}</p>
<p><button data-do="confirm">Confirm it</button></p>
<div class="sec"><b>Or offer other times</b> <span class="muted">(one to three; they pick one and it books)</span>${grid}
<p style="margin-top:10px"><textarea id="sn" placeholder="A line to ${esc(first)} (optional)"></textarea></p>
<p><button class="q" data-do="suggest">Send these times</button></p></div>
<div class="sec"><b>Or say you can't make it</b>
<p><textarea id="dn" placeholder="A line to ${esc(first)} (optional)"></textarea></p>
<p><button class="q" data-do="decline">Tell ${esc(first)}</button></p></div>
</div>`;
    return sendPage(reply, 200, pageHtml(`${b.name}, ${when}`, body, POST_SCRIPT(b.decideKey!)));
  });

  app.post(
    "/office/booking/decide/:id",
    { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const id = String((req.params as any).id || "");
      const body: any = req.body || {};
      const store = readStore();
      const b = store.bookings.find((x) => x.id === id);
      const host =
        b && !sameKey(String(body.k || ""), b.decideKey) ? await officeHostFromReq(req) : null;
      if (!b || (!host && !sameKey(String(body.k || ""), b.decideKey)))
        return reply.code(404).send({ ok: false, message: "That link doesn't work any more." });
      const message = await decide(b, String(body.do || ""), body.times, body.note);
      return reply.send({ ok: true, message });
    },
  );

  // The visitor taking a time the host offered: booked at once, no second wait.
  app.get("/office/booking/offer/:id", async (req, reply) => {
    const id = String((req.params as any).id || "");
    const q: any = req.query || {};
    const k = String(q.k || "");
    const start = String(q.start || "");
    const store = readStore();
    const b = store.bookings.find((x) => x.id === id);
    if (!b || !sameKey(k, b.offerKey) || !(b.offered || []).includes(start))
      return sendPage(
        reply,
        404,
        pageHtml(
          "Not found",
          `<h1>That link doesn't work</h1><p>Pick a time at <a href="${OFFICE_LINK}/book">${OFFICE_SHOWN}/book</a>, or reply to ${esc(ownerFirst())}'s email.</p>`,
        ),
      );
    const taken = store.bookings.some(
      (x) =>
        x.email.toLowerCase() === b.email.toLowerCase() &&
        active(x) &&
        (b.offered || []).includes(x.start),
    );
    if (taken)
      return sendPage(
        reply,
        200,
        pageHtml(
          "Booked",
          `<h1>You're booked</h1><p>One of ${esc(ownerFirst())}'s times is already yours. The invite is in your email.</p>`,
        ),
      );
    if (!openSlots(store).includes(start))
      return sendPage(
        reply,
        200,
        pageHtml(
          "Taken",
          `<h1>That time's just gone</h1><p>Try another of ${esc(ownerFirst())}'s times, or pick one at <a href="${OFFICE_LINK}/book">${OFFICE_SHOWN}/book</a>.</p>`,
        ),
      );
    const body = `<div id="main"><h1>${esc(whenPlain(start))} Atlantic<span data-local="${esc(start)}"></span></h1>
<p>With ${esc(ownerName())}, ${esc(officeFirm())}. ${esc(String(store.settings.slotMin))} minutes, in the office: no app, no sign-in.</p>
<p><button data-do="take" data-start="${esc(start)}">Book it</button></p></div>`;
    return sendPage(reply, 200, pageHtml("Book this time", body, POST_SCRIPT(b.offerKey!)));
  });

  app.post(
    "/office/booking/offer/:id",
    { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const id = String((req.params as any).id || "");
      const body: any = req.body || {};
      const start = String(body.start || "");
      const store = readStore();
      const b = store.bookings.find((x) => x.id === id);
      if (!b || !sameKey(String(body.k || ""), b.offerKey) || !(b.offered || []).includes(start))
        return reply.code(404).send({ ok: false, message: "That link doesn't work any more." });
      const mine = store.bookings.find(
        (x) =>
          x.email.toLowerCase() === b.email.toLowerCase() &&
          active(x) &&
          (b.offered || []).includes(x.start),
      );
      if (mine)
        return reply.send({
          ok: true,
          message: `You're already booked for ${whenPlain(mine.start)} Atlantic. The invite is in your email.`,
        });
      const r = book(store, {
        start,
        name: b.name,
        email: b.email,
        note: b.note,
        by: "visitor",
        agreed: true,
      });
      if (!r.ok)
        return reply.send({
          ok: false,
          message:
            r.error === "slot_taken"
              ? `That time's just gone. Try another of ${ownerFirst()}'s times, or reply to his email.`
              : `That couldn't be booked. Reply to ${ownerFirst()}'s email and he'll sort it.`,
        });
      writeStore(store);
      void mailBooked(r.booking);
      void alertOffice("booking", r.booking.id, {
        title: `${r.booking.name} took ${whenPlain(r.booking.start)}`,
        body: "One of the times you offered. It's booked and on your office calendar.",
      });
      return reply.send({
        ok: true,
        message: `Booked: ${whenPlain(start)} Atlantic. The invite is on its way to your email.`,
      });
    },
  );

  // The feed Outlook subscribes to (Add calendar → From internet). The key in
  // the address is the only lock, so it is long and can be replaced.
  app.get("/office/calendar/:token", async (req, reply) => {
    const key = String((req.params as any).token || "").replace(/\.ics$/, "");
    const store = readStore();
    if (!key || key !== store.settings.feedKey) return reply.code(404).send("Not found");
    const now = Date.now();
    const events = store.bookings
      .filter((b) => Date.parse(b.end) > now - 60 * 86400_000)
      .map(hostEvent);
    reply.header("Content-Type", "text/calendar; charset=utf-8");
    reply.header("Cache-Control", "no-store");
    return reply.send(icsCalendar(events, "Office follow-ups"));
  });

  // The day-before reminder: once, for bookings made more than a day ahead.
  const remind = () => {
    try {
      const store = readStore();
      const now = Date.now();
      let changed = false;
      for (const b of store.bookings) {
        const t = Date.parse(b.start);
        // A request still waiting: nudge the host once, 12 hours on.
        if (
          b.status === "pending" &&
          active(b) &&
          !b.nudgedAt &&
          t > now &&
          now - Date.parse(b.createdAt) > 12 * 3600_000
        ) {
          b.nudgedAt = new Date(now).toISOString();
          changed = true;
          void mailNudge(b);
        }
        if (!confirmed(b) || b.remindedAt || t <= now || t - now > 24 * 3600_000) continue;
        if (t - Date.parse(b.createdAt) < 30 * 3600_000) continue; // booked recently: they know
        b.remindedAt = new Date(now).toISOString();
        changed = true;
        void mailReminder(b);
      }
      if (changed) writeStore(store);
    } catch (e) {
      swallow(e);
    }
  };
  const timer = setInterval(remind, 15 * 60_000);
  timer.unref?.();
  app.addHook("onClose", async () => clearInterval(timer));
}

function readStoreKey(): string {
  return randomBytes(18).toString("base64url");
}
