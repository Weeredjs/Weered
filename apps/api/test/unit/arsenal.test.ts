import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  cleanName,
  fileById,
  filesOf,
  mayRead,
  removeFile,
  saveFile,
  sniff,
} from "../../src/lib/arsenal";

// The Arsenal (2026-12-05).
beforeAll(() => {
  process.env.ARSENAL_DIR = path.join(os.tmpdir(), `arsenal-${process.pid}`);
  process.env.ARSENAL_MIN_FREE_GB = "0";
});

describe("what goes in the Arsenal", () => {
  it("knows a file by its first bytes, not its name alone", () => {
    expect(sniff(Buffer.from("%PDF-1.7 ..."), "x.pdf")?.kind).toBe("pdf");
    expect(sniff(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), "a.png")?.kind).toBe("image");
    expect(sniff(Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0, 0]), "Census.xlsx")?.kind).toBe("sheet");
    expect(sniff(Buffer.from("a,b\n1,2"), "c.csv")?.kind).toBe("csv");
    expect(sniff(Buffer.from("<html><script>"), "evil.pdf")).toBeNull();
    expect(sniff(Buffer.from([0x50, 0x4b, 3, 4]), "thing.docx")).toBeNull();
  });

  it("keeps a member's file to them, and refuses what isn't allowed", () => {
    const f = saveFile("u1", "Renewal 2027.pdf", Buffer.from("%PDF-1.7 hello"));
    expect(typeof f).toBe("object");
    if (typeof f === "string") return;
    expect(filesOf("u1").map((x) => x.id)).toContain(f.id);
    expect(filesOf("u2")).toHaveLength(0);
    expect(fileById(f.id)?.name).toBe("Renewal 2027.pdf");
    expect(mayRead(f, "u1", "")).toBe(true);
    expect(mayRead(f, "u2", "some-room")).toBe(false);
    expect(saveFile("u1", "x.exe", Buffer.from("MZ...."))).toBe("type");
    expect(removeFile("u2", f.id)).toBe(false);
    expect(removeFile("u1", f.id)).toBe(true);
    expect(fileById(f.id)).toBeNull();
  });

  it("cleans a file's name", () => {
    expect(cleanName('a/b\c"<x>.pdf')).toBe("abcx.pdf");
    expect(cleanName("")).toBe("File");
  });
});
