import type { FastifyReply, FastifyRequest } from "fastify";

// A picture or a file reaches us as one long string in a JSON body, so the few
// routes that take one accept far more than the megabyte every other route
// stops at. For those, everything that can be known about a request before its
// body is read is settled before its body is read: who is sending, and how much.

/** Every ordinary route's limit (Fastify's own). A body over this is a file. */
export const FILE_OVER = 1024 * 1024;

/**
 * Settings for a route that takes a picture or a file of up to `bytes`:
 * `app.post(path, { ...takesFile(…), config }, handler)`. The sender is checked
 * first, and the request has to state its length, so it has been counted
 * (lib/writeBudget.ts).
 *
 * This is the last step before the body: the rate limit has had its turn.
 */
export function takesFile(bytes: number, sender: (req: any) => unknown, error = "unauthorized") {
  return {
    bodyLimit: bytes,
    preParsing: async (req: FastifyRequest, reply: FastifyReply) => {
      if (!sender(req)) return reply.code(401).send({ ok: false, error });
      if (req.headers["transfer-encoding"])
        return reply.code(411).send({
          ok: false,
          error: "length_required",
          message: "An upload has to say how big it is (Content-Length).",
        });
    },
  };
}

// The marks a list or an object is made of. A file is one string with a few
// words beside it (its name, the room), so it holds a handful of them.
const MARKS = [",", "[", "{"];
const MARKS_MAX = 1_000;

/** Is this body a file, going by its shape? Stops counting at the limit. */
export function looksLikeFile(json: string): boolean {
  let n = 0;
  for (const mark of MARKS)
    for (let at = json.indexOf(mark); at !== -1; at = json.indexOf(mark, at + 1))
      if (++n > MARKS_MAX) return false;
  return true;
}
