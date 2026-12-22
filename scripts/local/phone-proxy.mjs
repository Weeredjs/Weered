// The local stack for the phone app, under Weered's real names.
//
// The app only knows https://weered.ca, so to try it against a local copy the
// emulator is told that weered.ca is this computer (steps in README.md), and
// this answers for all its names. The app on trial is the one people get.
//
//   weered.ca      -> http://127.0.0.1:3000   (Next)
//   api.weered.ca  -> http://127.0.0.1:4000   (the API)
//   ws.weered.ca   -> ws://127.0.0.1:4001
//   livekit.weered.ca -> ws://127.0.0.1:7880  (a local LiveKit, for calls)
//
// CERT_DIR holds key.pem and cert.pem, made on the spot and used nowhere else.
// No dependencies: node scripts/local/phone-proxy.mjs

import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";

const PORT = Number(process.env.PHONE_PROXY_PORT || 8443);
const DIR = process.env.CERT_DIR || ".";
const PORTS = { "api.weered.ca": 4000, "ws.weered.ca": 4001, "livekit.weered.ca": 7880 };
const portFor = (req) => PORTS[String(req.headers.host || "").split(":")[0]] || 3000;

const server = https.createServer(
  { key: fs.readFileSync(`${DIR}/key.pem`), cert: fs.readFileSync(`${DIR}/cert.pem`) },
  (req, res) => {
    const port = portFor(req);
    const headers = { ...req.headers, "x-forwarded-proto": "https" };
    const up = http.request(
      { host: "127.0.0.1", port, method: req.method, path: req.url, headers },
      (r) => {
        res.writeHead(r.statusCode || 502, r.headers);
        r.pipe(res);
      },
    );
    up.on("error", (e) => {
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
      res.end(`phone proxy: :${port} unreachable (${e.code || e.message})`);
    });
    req.pipe(up);
  },
);

server.on("upgrade", (req, socket, head) => {
  const up = net.connect(portFor(req), "127.0.0.1", () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2)
      lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    up.write(lines.join("\r\n") + "\r\n\r\n");
    if (head?.length) up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  });
  const close = () => {
    socket.destroy();
    up.destroy();
  };
  up.on("error", close);
  socket.on("error", close);
});

server.listen(PORT, "127.0.0.1", () => console.log(`phone proxy on https://127.0.0.1:${PORT}`));
