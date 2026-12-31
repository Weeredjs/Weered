import pino from "pino";

const isProd = process.env.NODE_ENV === "production";

/** An address as the log keeps it: without what lets someone in. A sign-in, an
 *  invite or an overlay's key in an address was written out whole. Where the
 *  pass is a part of the path, the route says so by calling it ":token". */
export function loggedUrl(url: unknown, route = ""): string {
  const [page, ...query] = String(url ?? "").split("?");
  const names = route.split("/");
  const shown = page.split("/").map((part, i) => (names[i] === ":token" ? "[hidden]" : part));
  return [shown.join("/"), ...query]
    .join("?")
    .replace(
      /([?&](?:token|ticket|code|state|key|k|invite|pass|password|secret|sig|claim|session_id)=)[^&#]*/gi,
      "$1[hidden]",
    );
}

// The single logging pipeline for the API. index.ts passes this instance to
// Fastify ({ logger }) so request logs and app logs share one stream/format.
export const logger = pino({
  level: process.env.LOG_LEVEL || (isProd ? "info" : "debug"),
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "headers.authorization",
      "headers.cookie",
    ],
    remove: false,
  },
  // Fastify's own fields for a request, with the address cleaned.
  serializers: {
    req: (r: any) => ({
      method: r?.method,
      url: loggedUrl(r?.url, r?.routeOptions?.url),
      host: r?.host,
      remoteAddress: r?.ip,
      remotePort: r?.socket?.remotePort,
    }),
  },
});

type Level = "debug" | "info" | "warn" | "error";

// console-compatible facade: accepts varargs like console.* but emits through
// pino. An Error anywhere in the args is lifted into pino's { err } serializer;
// everything else is joined into the message (predictable, grep-friendly).
function emit(level: Level, args: unknown[]): void {
  let err: Error | undefined;
  const parts: string[] = [];
  for (const a of args) {
    if (a instanceof Error && !err) {
      err = a;
    } else if (typeof a === "string") {
      parts.push(a);
    } else {
      try {
        parts.push(typeof a === "object" && a !== null ? JSON.stringify(a) : String(a));
      } catch {
        parts.push(String(a));
      }
    }
  }
  const msg = parts.join(" ").trim();
  if (err) {
    logger[level]({ err }, msg || err.message);
  } else {
    logger[level](msg);
  }
}

// Deliberately-swallowed errors still leave a debug breadcrumb (suppressed at
// the default prod `info` level, surfaced under LOG_LEVEL=debug). Makes the
// common "best effort, don't block the request" pattern explicit and observable
// instead of silently dropping the error on the floor.
export function swallow(err?: unknown): void {
  if (err !== undefined) logger.debug({ err }, "swallowed");
  else logger.debug("swallowed");
}

export const log = {
  log: (...a: unknown[]) => emit("info", a),
  info: (...a: unknown[]) => emit("info", a),
  warn: (...a: unknown[]) => emit("warn", a),
  error: (...a: unknown[]) => emit("error", a),
  debug: (...a: unknown[]) => emit("debug", a),
};
