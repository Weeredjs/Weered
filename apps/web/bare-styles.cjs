// Styles written as strings (the office's sheets, a page's own <style>) go to
// every visitor as they stand, notes and all, where a real stylesheet's notes
// are dropped by the build. This drops theirs too (next.config.js), so a note
// can sit beside the rule it's about and stay here. What the build came out
// with is checked by served-notes.mjs.
const ts = require("typescript");

/** A note in a stylesheet: at the start of a line, or after a rule. */
const NOTE = /(^|[\s;{},)])\/\*[\s\S]*?\*\//g;

/** The source without them, every line still where it was. */
function bareStyles(source, path) {
  if (!source.includes("/*") || !source.includes("`")) return source;
  const kind = path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, false, kind);
  const notes = [];
  const look = (n) => {
    // A template's text, or a piece of it between two ${}.
    if (
      ts.isNoSubstitutionTemplateLiteral(n) ||
      ts.isTemplateHead(n) ||
      ts.isTemplateMiddleOrTemplateTail(n)
    ) {
      const from = n.getStart(file);
      for (const m of source.slice(from, n.end).matchAll(NOTE))
        notes.push([from + m.index + m[1].length, from + m.index + m[0].length]);
    }
    ts.forEachChild(n, look);
  };
  look(file);
  notes.sort((a, b) => b[0] - a[0]);
  let out = source;
  for (const [a, b] of notes)
    out = out.slice(0, a) + out.slice(a, b).replace(/[^\n]/g, "") + out.slice(b);
  return out;
}

module.exports = function (source) {
  return bareStyles(source, this.resourcePath);
};
module.exports.bareStyles = bareStyles;
