import { createServer, type Server } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { register } from "../instrumentation";

// Live connections go to the API's own address. A request for one that reaches
// the pages' server gets the page.
let server: Server;
let port: number;

beforeEach(async () => {
  server = createServer((_req, res) => res.end("a page"));
  server.on("upgrade", () => {}); // as Next's own server does
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  port = (server.address() as AddressInfo).port;
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
});

afterEach(() => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  server.close();
});

/** The first line of the answer to a request for a live connection. */
function askLive(): Promise<string> {
  return new Promise((done) => {
    const c = connect(port, "127.0.0.1", () =>
      c.write(
        "GET /home HTTP/1.1\r\nHost: weered.ca\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
      ),
    );
    const end = (line: string) => {
      clearTimeout(late);
      c.destroy();
      done(line);
    };
    const late = setTimeout(() => end("nothing"), 1500);
    c.on("data", (d) => end(d.toString().split("\r\n")[0]));
    c.on("error", () => end("refused"));
  });
}

const page = async () => (await fetch(`http://127.0.0.1:${port}/`)).text();

describe("the pages' server", () => {
  // First, while nothing has been set up in this process yet.
  it("keeps the development server's page refresh", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await register();
    expect(await page()).toBe("a page");
    expect(server.listenerCount("upgrade")).toBe(1);
  });

  it("answers a request for a live connection with the page", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await register();
    expect(await page()).toBe("a page");
    expect(await askLive()).toBe("HTTP/1.1 200 OK");
    expect(await page()).toBe("a page");
  });
});
