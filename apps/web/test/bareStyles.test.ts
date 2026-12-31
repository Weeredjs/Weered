import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const { bareStyles } = createRequire(import.meta.url)("../bare-styles.cjs") as {
  bareStyles: (source: string, path: string) => string;
};
const root = join(__dirname, "..");

/** Every piece of text in the code, as it will be in the browser. */
function strings(code: string, path: string): string[] {
  const kind = path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, false, kind);
  const out: string[] = [];
  const look = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n))
      out.push(n.text);
    ts.forEachChild(n, look);
  };
  look(file);
  return out;
}

describe("the notes in a style string", () => {
  it("go, and every line stays where it was", () => {
    const code = [
      "/* a note about the code: the build drops it by itself */",
      "export const CSS = String.raw`",
      "/* a note about the bar,",
      "   over two lines */",
      ".bar{color:red} /* and one after a rule */",
      ".gap{width:${GAP}px}/* after a value */",
      "`;",
      'const kinds = "image/*,video/*";',
      "const say = `${a} and image/*`;",
    ];
    expect(bareStyles(code.join("\n"), "x.ts").split("\n")).toEqual([
      code[0],
      code[1],
      "",
      "",
      ".bar{color:red} ",
      ".gap{width:${GAP}px}",
      ...code.slice(6),
    ]);
  });

  it("are gone from every style in the app", () => {
    const left = ["app", "components", "lib"].flatMap((dir) =>
      readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && /\.tsx?$/.test(f.name))
        .map((f) => join(f.parentPath, f.name))
        .flatMap((path) => {
          const code = readFileSync(path, "utf8");
          if (!code.includes("/*")) return [];
          return strings(bareStyles(code, path), path)
            .flatMap((s) => s.match(/\/\*(?![*/])[^*]{4,}?\*\//g) || [])
            .map((note) => `${path}: ${note.slice(0, 90)}`);
        }),
    );
    expect(left).toEqual([]);
  });
});
