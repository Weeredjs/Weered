import * as Sentry from "@sentry/node";
import { swallow } from "./logger";

/**
 * Error reports, and the one way out they have.
 *
 * When this server breaks, a report goes to Sentry, a company in the United
 * States. It says what broke and where: the kind of error, the lines of our own
 * code it came through, and the route as the code writes it ("/invites/:token").
 * It never says who was asking, the address they asked for or what they sent.
 * An error's own words stay here too, since they often quote what somebody
 * typed; the server's log has them (index.ts writes every one).
 *
 * The list is of what may leave, not of what may not. Left to its defaults the
 * library watches every request and every call to another service and sends what
 * it saw, so it's started without those parts. And whatever it does send, now
 * or in a later version, is rebuilt here from the fields named below before it
 * goes. Anything that isn't an error stays home.
 *
 * Nothing else imports the library (test/unit/errorReports.test.ts checks, and
 * starts it for real to read what comes out).
 */

type Loose = Record<string, unknown>;
type Transport = ReturnType<typeof Sentry.makeNodeTransport>;
type Parcel = Parameters<Transport["send"]>[0];

/** A caller's own mistake, or another service having a bad day: nothing of ours to fix. */
const NOT_OURS = [
  "Bad escaped character in JSON",
  "Unexpected token",
  "Unexpected end of JSON input",
  "Unsupported Media Type",
  "Body cannot be empty",
  "FST_ERR_CTP_INVALID_MEDIA_TYPE",
  "FST_ERR_CTP_EMPTY_JSON_BODY",
  "Internal server error",
  "api_error",
  "overloaded_error",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "fetch failed",
];

/** The only words of an error that may leave: the engine's and the database's set phrases. */
const PHRASES = [
  "Cannot read properties of undefined",
  "Cannot read properties of null",
  "Cannot set properties of undefined",
  "Cannot set properties of null",
  "is not a function",
  "is not a constructor",
  "is not defined",
  "is not iterable",
  "Maximum call stack size exceeded",
  "Invalid time value",
  "Invalid array length",
  "Can't reach database server",
  "Timed out fetching a new connection",
  "Unique constraint failed",
  "Foreign key constraint",
  "Transaction already closed",
];

function words(text: unknown): string {
  const said = typeof text === "string" ? text : "";
  const call = said.match(/`(prisma\.\w{1,60}\.\w{1,60}\(\))`/)?.[1];
  const known = PHRASES.filter((p) => said.includes(p));
  return [call, ...known].filter(Boolean).join(": ") || "In the server's log";
}

const FRAME = [
  "function",
  "module",
  "filename",
  "abs_path",
  "lineno",
  "colno",
  "in_app",
  "pre_context",
  "context_line",
  "post_context",
];

/** What a report is labelled with, and the only shape each label can have. */
const TAGS: Record<string, RegExp> = {
  route: /^\/[\w\-/:.*]{0,150}$/,
  method: /^[A-Z]{3,7}$/,
  code: /^[A-Z][A-Z0-9_]{1,40}$/,
};

function pick(from: Loose, names: readonly string[]): Loose {
  return Object.fromEntries(names.filter((n) => from[n] !== undefined).map((n) => [n, from[n]]));
}

function rebuildError(e: Loose): Loose {
  const frames = (e.stacktrace as { frames?: Loose[] } | undefined)?.frames ?? [];
  const mechanism = (e.mechanism ?? {}) as Loose;
  return {
    type: /^[A-Za-z_$][\w$]{0,60}$/.test(String(e.type)) ? e.type : "Error",
    value: words(e.value),
    mechanism: { type: "generic", handled: mechanism.handled === true },
    // Sentry takes no empty list: an error without a stack goes without one.
    ...(frames.length ? { stacktrace: { frames: frames.map((f) => pick(f, FRAME)) } } : {}),
  };
}

function rebuild(event: Loose): Loose {
  const errors = (event.exception as { values?: Loose[] } | undefined)?.values ?? [];
  const tags = (event.tags ?? {}) as Loose;
  return {
    ...pick(event, ["event_id", "timestamp", "platform", "level", "environment", "release"]),
    sdk: {
      name: "sentry.javascript.node",
      version: Sentry.SDK_VERSION,
      // Said outright, or the service may guess whose IP address this was.
      settings: { infer_ip: "never" },
    },
    exception: { values: errors.map(rebuildError) },
    tags: Object.fromEntries(
      Object.entries(TAGS)
        .filter(([name, shape]) => shape.test(String(tags[name] ?? "")))
        .map(([name]) => [name, tags[name]]),
    ),
  };
}

/** The errors in a parcel, rebuilt; null when it holds none. */
function onlyErrors(parcel: Parcel): Parcel | null {
  const [head, items] = parcel as unknown as [Loose, [Loose, Loose][]];
  const errors = items
    .filter(([kind, event]) => kind.type === "event" && event.exception)
    .map(([, event]) => [{ type: "event" }, rebuild(event)]);
  if (!errors.length) return null;
  return [pick(head, ["event_id", "sent_at"]), errors] as unknown as Parcel;
}

/** The library's own way out, with the rebuilding in front of it. A parcel that can't be rebuilt isn't sent. */
function oneWayOut(transport: Transport): Transport {
  return {
    flush: (ms) => transport.flush(ms),
    send: (parcel) => {
      let out: Parcel | null = null;
      try {
        out = onlyErrors(parcel);
      } catch (e) {
        swallow(e);
      }
      return out ? transport.send(out) : Promise.resolve({});
    },
  };
}

/** Reports are on when SENTRY_DSN_API says where they go. */
export function startErrorReports(dsn = process.env.SENTRY_DSN_API): void {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || "production",
    ignoreErrors: NOT_OURS,
    // Nothing that watches requests, calls to other services or the console.
    defaultIntegrations: false,
    integrations: [
      Sentry.eventFiltersIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.contextLinesIntegration(),
    ],
    skipOpenTelemetrySetup: true,
    registerEsmLoaderHooks: false,
    sendClientReports: false,
    transport: (options) => oneWayOut(Sentry.makeNodeTransport(options)),
  });
}

/** Report an error, with the route it happened on when there is one: the route as written, never the address. */
export function reportError(
  err: unknown,
  req?: { method: string; routeOptions?: { url?: string } },
): void {
  try {
    const code = (err as { code?: unknown } | null | undefined)?.code;
    Sentry.captureException(err, {
      tags: {
        route: req?.routeOptions?.url,
        method: req?.method,
        code: typeof code === "string" ? code : undefined,
      },
    });
  } catch (e) {
    swallow(e);
  }
}

/** Wait for the last report to go, before the server stops. */
export function sendLastReports(ms: number): PromiseLike<boolean> {
  return Sentry.close(ms);
}
