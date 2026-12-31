// Does the key GitHub signs desktop updates with match the one the app trusts?
//   node scripts/desktop-key-check.mjs <file> <file>.sig
// The signature is what `tauri signer sign` writes: a minisign signature,
// base64 again on top. The app's side is plugins.updater.pubkey in
// tauri.conf.json, and this makes the same check the app makes on an update.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const [file, sigFile, confFile = "apps/desktop/src-tauri/tauri.conf.json"] = process.argv.slice(2);
const line2 = (b64) =>
  Buffer.from(Buffer.from(b64.trim(), "base64").toString("utf8").split("\n")[1], "base64");

// Both begin with 2 letters for the method and 8 bytes naming the key.
const key = line2(JSON.parse(readFileSync(confFile, "utf8")).plugins.updater.pubkey);
const sig = line2(readFileSync(sigFile, "utf8"));
const name = (b) => Buffer.from(b.subarray(2, 10)).reverse().toString("hex").toUpperCase();

if (name(key) !== name(sig)) {
  console.error(`Signed with key ${name(sig)}, but the app trusts ${name(key)}.`);
  process.exit(1);
}
const data = readFileSync(file);
const signed =
  sig.subarray(0, 2).toString() === "ED" ? createHash("blake2b512").update(data).digest() : data;
const publicKey = createPublicKey({
  key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), key.subarray(10, 42)]),
  format: "der",
  type: "spki",
});
if (!verify(null, signed, publicKey, sig.subarray(10, 74))) {
  console.error("The signature doesn't hold.");
  process.exit(1);
}
console.log(`The app would accept it: signed with key ${name(key)}.`);
