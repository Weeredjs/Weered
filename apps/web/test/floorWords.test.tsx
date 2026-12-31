// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import ts from "typescript";
import { floorWords } from "../lib/floorWords";
import DiscoverPicker from "../app/lobby/[id]/admin/DiscoverPicker";
import { DeleteTab } from "../app/lobby/[id]/admin/DeleteTab";

// The owner's pages and the forum are the same files on both sites. On Reply
// All their reader runs a firm's floor (2026-12-29: they were told about "this
// lobby", "your three free communities" and "Weered's staff").
const onReplyAll = () => document.documentElement.setAttribute("data-pro-host", "1");
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-pro-host");
});
const floor = { id: "acme", name: "Acme Benefits", discover: "link" } as any;

describe("a shared page's words on Reply All", () => {
  it("calls a lobby and a community a floor, and the site by its name", () => {
    expect(floorWords("this lobby's rooms, your communities, on Weered")).toBe(
      "this floor's rooms, your floors, on Reply All",
    );
    expect(floorWords("Community Password")).toBe("Floor Password");
    expect(floorWords("from your host (Admin → Host) or from Weered")).toBe(
      "from your host (Admin → Front desk) or from Reply All",
    );
  });

  it("closing a floor says so, and says nothing of Weered's free communities", () => {
    onReplyAll();
    const { container } = render(<DeleteTab lobby={floor} isOwner />);
    expect(screen.getByRole("button", { name: "Close this floor" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/weered|lobb|communit/i);
  });

  it("and Weered's own page reads as it did", () => {
    const { container } = render(<DeleteTab lobby={floor} isOwner />);
    expect(screen.getByRole("button", { name: "Delete this community" })).toBeTruthy();
    expect(container.textContent).toContain("Weered's staff can bring it back");
  });

  it("a floor's owner is told where it's listed, not offered Weered's lists", () => {
    onReplyAll();
    render(<DiscoverPicker lobby={{ ...floor, discoverFloor: true }} onRefresh={() => {}} />);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.getByText(/in the building and the directory/)).toBeTruthy();
    cleanup();
    render(<DiscoverPicker lobby={floor} onRefresh={() => {}} />);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
  });
});

describe("every sentence on the owner's pages and the forum", () => {
  const WEB = join(__dirname, "..");
  const DIRS = [
    "app/lobby/[id]/admin",
    "app/lobby/[id]/admin/automod",
    "app/forum/mod-queue",
    "components/forum",
    "components/build",
  ];
  const WORD = /\b(lobby|lobbies|community|communities|weered)\b/i;
  // Never shown on a floor: the tabs switched off there (admin/page.tsx
  // OFFICE_OFF) and what only they or a game's lobby open.
  const NOT_THERE = new Set([
    "AcServersEditor.tsx",
    "ChallengesTab.tsx",
    "FlairEditor.tsx",
    "StartggEditor.tsx",
    "TiersTab.tsx",
    "TournamentsTab.tsx",
  ]);
  // Lists said through say() where they're drawn, or given a floor's own names.
  const SAID_LATER = new Set(["MODE_WORDS", "WHO", "KINDS", "NAV_ITEMS", "CHOICES"]);
  // Weered's own: its /forum, which Reply All has no page for, a lobby it
  // features, and its listing hold (a floor's owner isn't shown the picker).
  const WEEREDS = [
    "Bug reports, feature requests, and community discussion",
    "All communities",
    "Weered features this community, so it stays public.",
    "New lobbies show in Weered&apos;s browse once three people have joined.",
  ];

  const textOf = (n: ts.Node): string | null => {
    if (ts.isJsxText(n)) return n.text;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))
      return ts.isImportDeclaration(n.parent) ? null : n.text;
    if (ts.isTemplateExpression(n))
      return [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" ");
    return null;
  };
  const handled = (n: ts.Node, sf: ts.SourceFile): boolean => {
    for (let p = n.parent; p; p = p.parent) {
      if (ts.isCallExpression(p) && p.expression.getText(sf) === "say") return true;
      if (ts.isConditionalExpression(p) && /^(pro|isProHost\(\))$/.test(p.condition.getText(sf)))
        return true;
      if (ts.isVariableDeclaration(p) && SAID_LATER.has(p.name.getText(sf))) return true;
    }
    return false;
  };

  it("is put through say(), so a floor's owner reads a floor's words", () => {
    const missed: string[] = [];
    for (const dir of DIRS)
      for (const f of readdirSync(join(WEB, dir))) {
        if (!f.endsWith(".tsx") || NOT_THERE.has(f)) continue;
        const src = readFileSync(join(WEB, dir, f), "utf8");
        const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
        const look = (n: ts.Node) => {
          const s = (textOf(n) || "")
            .replace(/--weered[\w-]*/g, "")
            .replace(/\s+/g, " ")
            .trim();
          // A sentence, not an address, a style or a key.
          const sentence = / /.test(s) && !/^(\/|https?:)|\/lobb(y|ies)\//.test(s);
          if (sentence && WORD.test(s) && !handled(n, sf) && !WEEREDS.some((w) => s.includes(w)))
            missed.push(
              `${f}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1} ${s.slice(0, 90)}`,
            );
          ts.forEachChild(n, look);
        };
        look(sf);
      }
    expect(missed).toEqual([]);
  });
});
