// Reading a line of Wikipedia's page source as plain words (lib/worldNews.ts):
// the sentence itself, the articles it links to, and the newspapers it cites.
//
// The text is a stranger's (anyone may edit Wikipedia), so a line is capped
// before it is read and every opening looks for its close once.
import { decodeEntities, stripTags } from "./htmlText";

const LINE_MAX = 4000;

export type WikiLink = {
  /** The article's title. */
  to: string;
  /** What the sentence calls it. */
  label: string;
  /** It opens the sentence, where any word has a capital. */
  first: boolean;
};
export type WikiCite = { name: string; url: string };
export type WikiLine = { text: string; links: WikiLink[]; cites: WikiCite[] };

/** The line without its hidden notes and its footnotes. */
function withoutNotes(raw: string): string {
  let s = raw;
  for (const [open, close] of [
    ["<!--", "-->"],
    ["<ref", "</ref>"],
  ]) {
    let out = "";
    let at = 0;
    for (;;) {
      const from = s.indexOf(open, at);
      if (from < 0) break;
      out += s.slice(at, from);
      const to = s.indexOf(close, from);
      if (to < 0) {
        at = s.length;
        break;
      }
      at = to + close.length;
    }
    s = out + s.slice(at);
  }
  return s;
}

/** What a template says in the sentence: a measure as "9.02 m", a wrapper as
 *  the words inside it, anything else as nothing. */
function templateWords(inside: string): string {
  const parts = inside.split("|").map((p) => p.trim());
  const name = parts[0].toLowerCase();
  const args = parts.slice(1).filter((p) => !/^[a-z]+\s*=/i.test(p));
  if (name === "convert" || name === "cvt") return args.slice(0, 2).join(" ");
  if (["nowrap", "avoid wrap", "ill", "interlanguage link", "nobr"].includes(name))
    return args[0] || "";
  if (name === "lang") return args[1] || "";
  return "";
}

/** Templates said or dropped, from the innermost out. */
function withoutTemplates(raw: string): string {
  let s = raw;
  for (let i = 0; i < 40; i++) {
    const close = s.indexOf("}}");
    if (close < 0) break;
    const open = s.lastIndexOf("{{", close);
    if (open < 0) break;
    s = s.slice(0, open) + templateWords(s.slice(open + 2, close)) + s.slice(close + 2);
  }
  return s;
}

const NOT_AN_ARTICLE = /^(?:file|image|category|template|portal|wikipedia|help|special):/i;

function readLink(inside: string, first: boolean): WikiLink | null {
  const bar = inside.indexOf("|");
  const to = (bar < 0 ? inside : inside.slice(0, bar)).split("#")[0].replace(/^:/, "").trim();
  if (!to || NOT_AN_ARTICLE.test(to)) return null;
  return { to, label: (bar < 0 ? inside : inside.slice(bar + 1)).replace(/'{2,}/g, ""), first };
}

/** "[https://... (''The Guardian'')]": who it is, and where. */
function readCite(inside: string): WikiCite | null {
  const gap = inside.search(/\s/);
  const url = gap < 0 ? inside : inside.slice(0, gap);
  if (!/^https:\/\/[^\s"'<>]+$/i.test(url)) return null;
  const name = decodeEntities(inside.slice(url.length))
    .replace(/'{2,}/g, "")
    .replace(/^[\s([]+|[\s)\]]+$/g, "")
    .trim();
  return { name: name.slice(0, 60) || new URL(url).hostname.replace(/^www\./, ""), url };
}

/** A line of page source as its words, its articles and its newspapers. */
export function readWikiLine(raw: string): WikiLine {
  const s = withoutTemplates(withoutNotes(String(raw || "").slice(0, LINE_MAX)));
  const links: WikiLink[] = [];
  const cites: WikiCite[] = [];
  let text = "";
  let at = 0;
  while (at < s.length) {
    const open = s.indexOf("[", at);
    if (open < 0) break;
    text += s.slice(at, open);
    const inner = s[open + 1] === "[";
    const close = s.indexOf(inner ? "]]" : "]", open);
    if (close < 0) {
      at = open;
      break;
    }
    const inside = s.slice(open + (inner ? 2 : 1), close);
    at = close + (inner ? 2 : 1);
    if (inner) {
      const link = readLink(inside, !text.replace(/['\s]/g, ""));
      if (link) {
        links.push(link);
        text += link.label;
      }
    } else {
      const cite = readCite(inside);
      if (cite) cites.push(cite);
      // A bracket in the sentence itself, not a link.
      else if (!/^https?:/i.test(inside)) text += `[${inside}]`;
    }
  }
  text += s.slice(at);
  return {
    text: decodeEntities(stripTags(text.replace(/'{2,}/g, "")))
      .replace(/\s+/g, " ")
      .replace(/ ([.,;:])/g, "$1")
      .trim(),
    links,
    cites,
  };
}

// A full stop after one of these is not the end of the sentence.
const SHORT = new Set(
  "mr mrs ms dr st no vs gen col lt sgt rep sen gov jr sr inc ltd co".split(" "),
);

/** A headline this long reads as a paragraph. */
const LONG = 105;
/** Where a long sentence can stop and still be true: before what led to it, or
 *  what came of it. */
const TURNS =
  /,? (?:following|amid|after|while|ahead of|in response to|in retaliation for) |, (?:as|with|where|which|who|killing|injuring|wounding|leaving|leading|causing|forcing|prompting|displacing|destroying|citing|accusing|saying) /g;

/** A long sentence as a headline and how it goes on, no word of it changed. */
function split(title: string, deck: string): { title: string; deck: string } {
  if (title.length <= LONG) return { title, deck };
  for (const m of title.matchAll(TURNS)) {
    const head = title.slice(0, m.index);
    const whole = (head.split('"').length + head.split(/[()]/).length) % 2 === 0;
    if (head.length < 45 || !whole || / the$/i.test(head)) continue;
    if (head.length > 135) break;
    const rest = `…${title.slice(m.index).replace(/^,? /, "")}`;
    return { title: head, deck: deck ? `${rest}. ${deck}` : rest };
  }
  return { title, deck };
}

/** A paragraph as its first sentence (the headline) and the rest. */
export function headline(text: string): { title: string; deck: string } {
  for (let i = text.indexOf(". "); i >= 0; i = text.indexOf(". ", i + 1)) {
    const word = text.slice(text.lastIndexOf(" ", i - 1) + 1, i).toLowerCase();
    if (i < 30 || word.length < 2 || word.includes(".") || SHORT.has(word)) continue;
    if (!/[A-Z\u00C0-\u00DE"\u201C\u2018\d]/.test(text[i + 2] || "")) continue;
    return split(text.slice(0, i), text.slice(i + 2));
  }
  return split(text.replace(/\.$/, ""), "");
}
