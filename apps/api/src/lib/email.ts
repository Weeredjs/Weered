import { stripTags } from "./htmlText";
import { log } from "./logger";
import nodemailer, { type Transporter } from "nodemailer";
import { Resend } from "resend";
import { floorsEmail } from "./owner";

let _resend: Resend | null = null;
let _transporter: Transporter | null = null;
let _warnedMissing = false;

function getResend(): Resend | null {
  if (_resend) return _resend;
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  _resend = new Resend(key);
  return _resend;
}

function getTransporter(): Transporter | null {
  if (_transporter) return _transporter;
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || host === "mail.yourhostingprovider.com" || !user || !pass) {
    return null;
  }

  _transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  return _transporter;
}

export type SendMailResult =
  { ok: true; messageId: string } | { ok: false; error: string; logOnly?: boolean };

export async function sendMail(opts: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** Where a reply goes (the contact form: the person who wrote in). */
  replyTo?: string;
  /** The sender's shown name; the address stays the verified one (the office
   *  mails as its own firm, 2026-11-16). */
  fromName?: string;
  /** A verified address of our own to send from in place of MAIL_FROM
   *  (Reply All's calendar: calendar@replyall.group, 2026-12-05). */
  fromAddress?: string;
  /** Files with the mail: the office's calendar invites (text/calendar). */
  attachments?: Array<{ filename: string; content: string; contentType: string }>;
}): Promise<SendMailResult> {
  const baseFrom =
    opts.fromAddress ||
    process.env.MAIL_FROM ||
    process.env.SMTP_FROM ||
    "Weered <onboarding@resend.dev>";
  const from = opts.fromName ? withName(baseFrom, opts.fromName) : baseFrom;
  // Replies to Reply All's mail go to a person; replyall.group takes no mail of
  // its own.
  if (!opts.replyTo && /@replyall\.group>?\s*$/i.test(from))
    opts = { ...opts, replyTo: raReplyTo() };

  const resend = getResend();
  if (resend) {
    try {
      const r = await resend.emails.send({
        from,
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        text: opts.text || stripHtml(opts.html),
        ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
        ...(opts.attachments?.length
          ? {
              attachments: opts.attachments.map((a) => ({
                filename: a.filename,
                content: Buffer.from(a.content, "utf8"),
                contentType: a.contentType,
              })),
            }
          : {}),
      } as any);
      if ((r as any).error) {
        log.error("[email:resend] send failed:", (r as any).error);
        return { ok: false, error: String((r as any).error?.message || (r as any).error) };
      }
      const id = (r as any).data?.id || "";
      return { ok: true, messageId: id };
    } catch (e: any) {
      log.error("[email:resend] send threw:", e?.message || e);
      return { ok: false, error: e?.message || "resend_send_failed" };
    }
  }

  const t = getTransporter();
  if (!t) {
    if (!_warnedMissing) {
      log.warn(
        "[email] No transport configured (need RESEND_API_KEY or SMTP_HOST/USER/PASS) — emails will be logged only.",
      );
      _warnedMissing = true;
    }
    log.log(`[email:logOnly] to=${opts.to} subject="${opts.subject}"`);
    log.log(`[email:logOnly] body:\n${opts.text || opts.html}`);
    return { ok: false, error: "transport_not_configured", logOnly: true };
  }
  try {
    const info = await t.sendMail({
      from,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text || stripHtml(opts.html),
      ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
      ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
    });
    return { ok: true, messageId: info.messageId };
  } catch (e: any) {
    log.error("[email:smtp] send failed:", e?.message || e);
    return { ok: false, error: e?.message || "send_failed" };
  }
}

/** "Name <a@b>" with another name; a bare address gets one. */
export function withName(from: string, name: string): string {
  const addr = from.match(/<([^>]+)>/)?.[1] || from.trim();
  const safe = name.replace(/["<>\r\n]/g, "").trim();
  return safe ? `"${safe}" <${addr}>` : from;
}

function stripHtml(html: string): string {
  return stripTags(html).replaceAll(/\s+/g, " ").trim();
}

const BRAND_COLOR = "#5800E5";
const ACCENT_COLOR = "#f5b700";
const APP_URL = process.env.APP_URL || "https://weered.ca";

function shellHtml(opts: {
  heading: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): string {
  const cta =
    opts.ctaLabel && opts.ctaUrl
      ? `<p style="margin:32px 0 12px"><a href="${opts.ctaUrl}" style="display:inline-block;background:${BRAND_COLOR};color:#fff;padding:14px 28px;border-radius:6px;font-family:monospace;font-weight:800;letter-spacing:1.2px;text-decoration:none;text-transform:uppercase;font-size:13px">${opts.ctaLabel}</a></p>
       <p style="margin:8px 0 0;font-size:11px;color:#888;font-family:monospace">If the button doesn't work, copy this link:<br/><span style="color:${BRAND_COLOR}">${opts.ctaUrl}</span></p>`
      : "";
  return `<!DOCTYPE html><html><body style="margin:0;background:#0c0b0a;font-family:system-ui,sans-serif;color:#e8e8f0;padding:40px 20px">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#15131a;border:1px solid #2a2435;border-radius:12px;padding:32px 28px">
      <tr><td>
        <div style="font-family:monospace;font-size:24px;font-weight:900;letter-spacing:-1px;color:#fff">WEERED</div>
        <div style="font-family:monospace;font-size:10px;font-weight:800;letter-spacing:2px;color:${ACCENT_COLOR};margin-top:4px">LOBBIES · CREWS · CRIME</div>
        <div style="height:2px;width:60px;background:${BRAND_COLOR};margin:16px 0 28px"></div>
        <h1 style="margin:0 0 16px;font-size:20px;font-weight:700;color:#fff">${opts.heading}</h1>
        <div style="font-size:14px;line-height:1.6;color:#cbcbd6">${opts.body}</div>
        ${cta}
        <div style="margin-top:36px;padding-top:20px;border-top:1px solid #2a2435;font-size:11px;color:#666;font-family:monospace">
          ${APP_URL.replace(/^https?:\/\//, "")} · this is a transactional email
        </div>
      </td></tr>
    </table>
  </body></html>`;
}

// ── Reply All's own account mail (a broker who joins at replyall.group never
// sees "Weered") ──────────────────────────────────────────────────────────────
export type MailBrand = "weered" | "replyall";
const RA_ORIGIN = "https://replyall.group";
export const raReplyTo = () => process.env.RA_REPLY_TO || floorsEmail();
/** Sender, name and reply-to for Reply All's account mail. */
export function raMailOpts(): { fromName: string; fromAddress?: string; replyTo: string } {
  return {
    fromName: "Reply All",
    fromAddress: process.env.CALENDAR_MAIL_FROM || undefined,
    replyTo: raReplyTo(),
  };
}

function raShellHtml(opts: {
  heading: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
}): string {
  return `<!DOCTYPE html><html><body style="margin:0;background:#081a30;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#E9EEF5;padding:40px 20px">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#0e2340;border:1px solid rgba(239,159,39,.35);border-radius:14px;padding:32px 28px">
      <tr><td>
        <div style="font-size:24px;font-weight:800;letter-spacing:-.5px;color:#fff">reply<span style="color:#EF9F27">all</span></div>
        <div style="height:3px;width:56px;background:#EF9F27;border-radius:2px;margin:14px 0 26px"></div>
        <h1 style="margin:0 0 14px;font-size:21px;font-weight:700;color:#fff">${opts.heading}</h1>
        <div style="font-size:15px;line-height:1.6;color:#D6E2F0">${opts.body}</div>
        <a href="${opts.ctaUrl}" style="display:inline-block;margin-top:24px;padding:12px 26px;background:#EF9F27;color:#14121F;text-decoration:none;border-radius:9px;font-weight:700;font-size:15px">${opts.ctaLabel}</a>
        <p style="margin:12px 0 0;font-size:12px;color:#93A6BE">If the button doesn't work, copy this link:<br/><span style="color:#F6C36A;word-break:break-all">${opts.ctaUrl}</span></p>
        <div style="margin-top:34px;padding-top:18px;border-top:1px solid rgba(255,255,255,.1);font-size:12px;color:#93A6BE">
          Reply All · replyall.group · Scotia Blue Technology, Halifax, Nova Scotia<br/>You're getting this because of something done with your account. Questions? Just reply.
        </div>
      </td></tr>
    </table>
  </body></html>`;
}

/** Reply All makes the username from the name someone typed, so its mail says
 *  what it is. */
const raSignsInAs = (username: string) =>
  `You sign in with this email address, or with your username: <b>${username}</b>.`;

/** To someone who asked for a new password on an account that has none. */
export function buildWaysInEmail(opts: { ways: string[]; brand?: MailBrand }): {
  subject: string;
  html: string;
} {
  const ra = opts.brand === "replyall";
  const site = ra ? "Reply All" : "Weered";
  const ways = opts.ways.join(" or ");
  const page = {
    heading: `You sign in with ${ways}.`,
    body: `Someone, hopefully you, asked for a new password for your ${site} account. It doesn't have one: you joined with ${ways}, and that's how you get in. Press the button, then Continue with ${ways}.<br/><br/>If it wasn't you, ignore this email. Nothing about your account has changed.`,
    ctaLabel: "Sign in",
    ctaUrl: ra ? `${RA_ORIGIN}/login?next=%2Flobby%2Fcommons` : `${APP_URL}/login`,
  };
  return { subject: `How you sign in to ${site}`, html: ra ? raShellHtml(page) : shellHtml(page) };
}

export function buildVerifyEmail(opts: { username: string; token: string; brand?: MailBrand }): {
  subject: string;
  html: string;
} {
  if (opts.brand === "replyall") {
    const url = `${RA_ORIGIN}/verify-email?token=${encodeURIComponent(opts.token)}`;
    return {
      subject: "Confirm your email for Reply All",
      html: raShellHtml({
        heading: "Confirm your email.",
        body: `Welcome to Reply All. Confirm this is your address and you're set: it's how your firm confirms you, and where meeting invites and notices come.<br/><br/>${raSignsInAs(opts.username)}<br/><br/>If you didn't sign up for Reply All, ignore this email. Nothing happens unless you confirm.<br/><br/>This link works for 24 hours.`,
        ctaLabel: "Confirm my email",
        ctaUrl: url,
      }),
    };
  }
  const url = `${APP_URL}/verify-email?token=${encodeURIComponent(opts.token)}`;
  return {
    subject: "Verify your Weered email",
    html: shellHtml({
      heading: `Verify your email, ${opts.username}.`,
      body: `Confirm your email so you can post in public forums, list items in the marketplace, and receive notifications.<br/><br/>If you didn't make a Weered account called ${opts.username}, ignore this email and don't click the button: someone typed your address by mistake, and nothing happens unless you confirm it.<br/><br/>This link expires in 24 hours.`,
      ctaLabel: "Verify email",
      ctaUrl: url,
    }),
  };
}

export function buildResetEmail(opts: { username: string; token: string; brand?: MailBrand }): {
  subject: string;
  html: string;
} {
  if (opts.brand === "replyall") {
    const url = `${RA_ORIGIN}/reset-password?token=${encodeURIComponent(opts.token)}`;
    return {
      subject: "Reset your Reply All password",
      html: raShellHtml({
        heading: "Choose a new password.",
        body: `Someone, hopefully you, asked to reset the password on your Reply All account. Press the button to choose a new one.<br/><br/>${raSignsInAs(opts.username)}<br/><br/>If it wasn't you, ignore this email and your password stays as it is. This link works for 1 hour.`,
        ctaLabel: "Choose a new password",
        ctaUrl: url,
      }),
    };
  }
  const url = `${APP_URL}/reset-password?token=${encodeURIComponent(opts.token)}`;
  return {
    subject: "Reset your Weered password",
    html: shellHtml({
      heading: `Reset your password, ${opts.username}.`,
      body: `Someone (hopefully you) asked to reset your password. Click below to choose a new one.<br/><br/>If you didn't request this, ignore this email — your password stays the same. Link expires in 1 hour.`,
      ctaLabel: "Reset password",
      ctaUrl: url,
    }),
  };
}
