// After a build: does anything it serves carry a note meant for us? Our own
// pages' code only (the libraries' chunks have their licences in them). A
// script's notes are gone by then, so one that's left is inside a string: a
// style that got past bare-styles.cjs. Run by the checks (.github/workflows).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dist = join(import.meta.dirname, process.env.NEXT_DIST_DIR || ".next");
const NOTE = /\/\*(?![!*/])[^*]{4,}?\*\//g;

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile() && /\.(js|css|html)$/.test(f.name))
    .map((f) => join(f.parentPath, f.name));

const found = [
  ...files(join(dist, "static", "chunks", "app")),
  ...files(join(dist, "static", "css")),
  ...files(join(dist, "server", "app")).filter((f) => f.endsWith(".html")),
].flatMap((f) =>
  (readFileSync(f, "utf8").match(NOTE) || []).map((n) => `${f}: ${n.slice(0, 120)}`),
);

if (found.length) {
  console.error(`${found.length} notes would be sent to visitors:\n${found.join("\n")}`);
  process.exit(1);
}
console.log("No notes in what's served.");
