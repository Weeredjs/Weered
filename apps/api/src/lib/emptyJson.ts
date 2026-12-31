import type { FastifyInstance } from "fastify";
import { FILE_OVER, looksLikeFile } from "./bigBody";

/**
 * An empty body sent as application/json reads as {} instead of failing the
 * whole request with 400 "Body cannot be empty" (FST_ERR_CTP_EMPTY_JSON_BODY).
 * The web's request helpers labelled every request JSON, so every bodiless
 * action failed silently: kick, unban, delete a post, leave a lobby. Sentry
 * ignores that error, which is why nobody saw it (2026-11-01 ops audit). The
 * web is fixed too; this covers every other client (phone, desktop, old tabs).
 * Anything with a body still goes through Fastify's own JSON parser, with its
 * prototype-poisoning guards.
 *
 * Every plugin inherits it. A route that takes more than a megabyte says so
 * itself (lib/bigBody.ts takesFile), and what it takes has to be a file.
 */
// Any server/logger flavour: the API's app carries its own pino logger type.
export function allowEmptyJsonBody(app: FastifyInstance<any, any, any, any, any>) {
  const parse = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    const text = String(body);
    if (text.trim() === "") return done(null, {});
    if (text.length > FILE_OVER && !looksLikeFile(text))
      return done(Object.assign(new Error("not_a_file"), { statusCode: 400 }));
    // Fastify types a parser as callback- or promise-style; its default JSON
    // parser is the callback kind (it answers through done, returns nothing).
    void parse(req, text, done);
  });
}
