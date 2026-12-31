import { subscribe } from "node:diagnostics_channel";
import type { Server } from "node:http";

/**
 * The pages' server answers pages and nothing else: live connections go to the
 * API's own address. So nothing listens for one here, and a request for one
 * gets the page, like any other request.
 *
 * Next makes the server and doesn't hand it over. Node names it with every
 * request it starts on, which is where we meet it.
 */
export function onlyPages() {
  subscribe("http.server.request.start", (message) => {
    const { server } = message as { server: Server };
    if (server.listenerCount("upgrade")) server.removeAllListeners("upgrade");
  });
}
