"use client";
// One comment and everything said in reply to it.
//
// The API has always returned the tree; this is the part that was missing. A
// node draws itself, then draws its children inside a clickable rail — the
// Reddit gesture, where the line down the left of a conversation collapses it.
import React from "react";
import Markdown from "./Markdown";
import AuthorBadge, { type Author } from "./AuthorBadge";
import { META, timeAgo } from "./ForumHelpers";
import { treeCount, MAX_DEPTH, INDENT_CAP } from "../../lib/commentTree";
import MarkdownComposer from "./MarkdownComposer";
import EditWords, { SendRow } from "./EditWords";
import LinkPreviewCard from "../LinkPreviewCard";
import { previewUrls } from "../../lib/forumLinks";
import { plural } from "../../lib/plural";

export type CommentT = {
  id: string;
  postId: string;
  parentId: string | null;
  depth: number;
  authorId: string;
  authorName: string;
  body: string;
  score: number;
  createdAt: string;
  editedAt?: string | null;
  author: Author;
  myVote: number;
  removed?: boolean;
  removedAt?: string | null;
  /** Deleted, and here only to hold up its answers. */
  gone?: boolean;
  children: CommentT[];
};

export type NodeCtx = {
  meId?: string | null;
  isMod: boolean;
  locked: boolean;
  canReply: boolean;
  highlightId: string | null;
  onVote: (id: string, value: number) => void;
  /** Null once it's up, else why it isn't. */
  onReply: (parentId: string, body: string) => Promise<string | null>;
  onEdit: (id: string, body: string) => Promise<string | null>;
  onReport: (id: string) => void;
  onRemove: (id: string) => void;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  openHover: (id: string, name: string, el: HTMLElement) => void;
  hoverClose: (ms: number) => void;
  /** Where a comment's link goes, when it isn't this page's own address. */
  linkTo?: (id: string) => string;
};

const ACCENT = "var(--weered-accent-2, #a78bfa)";

/** After when it was said: its author has changed it since. */
export function Edited({ at }: { at?: string | null }) {
  if (!at) return null;
  return (
    <span
      title={new Date(at).toLocaleString()}
      style={{ fontSize: 10, opacity: 0.3, whiteSpace: "nowrap" }}
    >
      &middot; edited
    </span>
  );
}

export default function CommentNode({ c, ctx }: { c: CommentT; ctx: NodeCtx }) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [replying, setReplying] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [editing, setEditing] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const kids = c.children || [];
  const hidden = treeCount(kids);
  const removed = c.removed ?? !!c.removedAt;
  const mine = !!ctx.meId && c.authorId === ctx.meId;
  const highlighted = ctx.highlightId === c.id;
  // The API refuses a reply whose parent is already at the depth limit, so the
  // button goes away rather than failing after someone has written a paragraph.
  const repliable = ctx.canReply && !ctx.locked && c.depth < MAX_DEPTH - 1;

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    const why = await ctx.onReply(c.id, body);
    setSending(false);
    setNote(why || "");
    if (why === null) {
      setDraft("");
      setReplying(false);
      setCollapsed(false);
    }
  }

  async function permalink() {
    const url = ctx.linkTo?.(c.id) || window.location.href.split("#")[0] + "#c-" + c.id;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // No leave to copy for them: it can still be copied by hand.
      window.prompt("Copy this link:", url);
    }
  }

  /** One of the words at a comment's foot. */
  const word = (label: string, press: () => void, color?: string, title?: string) => (
    <button
      type="button"
      className="weered-comment-act"
      onClick={press}
      title={title}
      aria-label={title}
      style={color ? { ...META, color } : META}
    >
      {label}
    </button>
  );

  if (collapsed) {
    return (
      <div id={"c-" + c.id} style={{ padding: "6px 12px" }}>
        <button
          onClick={() => setCollapsed(false)}
          style={{
            ...META,
            display: "flex",
            alignItems: "center",
            gap: 8,
            width: "100%",
            textAlign: "left",
            fontSize: 11,
          }}
        >
          <span style={{ color: ACCENT, fontWeight: 900 }}>[+]</span>
          <span style={{ color: "rgba(229,231,235,.6)" }}>{c.authorName || "Deleted"}</span>
          <span style={{ opacity: 0.45 }}>&middot; {plural(c.score, "point")}</span>
          {hidden > 0 && (
            <span style={{ opacity: 0.45 }}>
              &middot; {hidden} {hidden === 1 ? "reply" : "replies"}
            </span>
          )}
        </button>
      </div>
    );
  }

  const answers = kids.length > 0 && (
    <div style={{ display: "flex", marginTop: 6 }}>
      {/* The rail is the collapse gesture: click the line beside a
          conversation and the whole conversation folds away. */}
      <button
        onClick={() => setCollapsed(true)}
        title="Collapse thread"
        aria-label="Collapse thread"
        className="weered-thread-rail"
        style={{
          flexShrink: 0,
          width: c.depth < INDENT_CAP ? 22 : 10,
          background: "none",
          border: "none",
          padding: 0,
          cursor: "pointer",
        }}
      >
        <span />
      </button>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        {kids.map((k) => (
          <CommentNode key={k.id} c={k} ctx={ctx} />
        ))}
      </div>
    </div>
  );

  if (c.gone)
    return (
      <div id={"c-" + c.id}>
        <div style={{ ...META, cursor: "default", padding: "6px 12px", fontStyle: "italic" }}>
          This comment was deleted.
        </div>
        {answers}
      </div>
    );

  return (
    <div id={"c-" + c.id}>
      <div
        style={{
          display: "flex",
          gap: 10,
          padding: "10px 12px",
          borderRadius: 10,
          background: highlighted
            ? "var(--weered-accent-bg, rgba(167,139,250,.09))"
            : "rgba(255,255,255,.02)",
          border: `1px solid ${highlighted ? "var(--weered-border2, rgba(167,139,250,.35))" : "rgba(255,255,255,.04)"}`,
          transition: "background .4s, border-color .4s",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 1,
            flexShrink: 0,
            width: 28,
          }}
        >
          <button
            className="weered-vote"
            onClick={() => ctx.onVote(c.id, c.myVote === 1 ? 0 : 1)}
            aria-label="Upvote"
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 2,
              color: c.myVote === 1 ? ACCENT : "rgba(255,255,255,.2)",
              fontSize: 11,
            }}
          >
            &#9650;
          </button>
          <span
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: c.score > 0 ? ACCENT : c.score < 0 ? "#ef4444" : "rgba(255,255,255,.3)",
            }}
          >
            {c.score}
          </span>
          <button
            className="weered-vote"
            onClick={() => ctx.onVote(c.id, c.myVote === -1 ? 0 : -1)}
            aria-label="Downvote"
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 2,
              color: c.myVote === -1 ? "#ef4444" : "rgba(255,255,255,.2)",
              fontSize: 11,
            }}
          >
            &#9660;
          </button>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "2px 6px",
              marginBottom: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <button
                onClick={() => setCollapsed(true)}
                title="Collapse"
                style={{ ...META, color: "rgba(148,163,184,.4)", fontWeight: 900, fontSize: 11 }}
              >
                [&minus;]
              </button>
              <AuthorBadge
                name={c.authorName}
                author={c.author}
                size={18}
                authorId={c.authorId}
                onHoverEnter={(e) =>
                  ctx.openHover(c.authorId, c.authorName, e.currentTarget as HTMLElement)
                }
                onHoverLeave={() => ctx.hoverClose(160)}
              />
            </div>
            <span style={{ fontSize: 10, opacity: 0.3, whiteSpace: "nowrap" }}>
              &middot; {timeAgo(c.createdAt)}
            </span>
            <Edited at={c.editedAt} />
          </div>

          {editing ? (
            <EditWords
              body={c.body}
              onSave={(to) => ctx.onEdit(c.id, to.body)}
              onClose={() => setEditing(false)}
            />
          ) : (
            <Markdown
              text={removed && ctx.isMod ? `[removed] ${c.body}` : c.body}
              style={{
                fontSize: 13,
                lineHeight: 1.65,
                color: removed ? "rgba(239,68,68,.6)" : "rgba(229,231,235,.75)",
                wordBreak: "break-word",
                fontStyle: removed ? "italic" : "normal",
              }}
            />
          )}
          {!removed &&
            !editing &&
            previewUrls(c.body, 1).map((u) => <LinkPreviewCard key={u} url={u} />)}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              marginTop: 8,
              alignItems: "center",
            }}
          >
            {repliable && !replying && word("Reply", () => setReplying(true), ACCENT)}
            {word(copied ? "link copied" : "link", () => void permalink())}
            {mine && !removed && !ctx.locked && !editing && word("edit", () => setEditing(true))}
            {ctx.canReply && !ctx.locked && c.depth >= MAX_DEPTH - 1 && (
              <span style={{ fontSize: 10, opacity: 0.35 }}>
                As deep as a thread goes &mdash; carry the point on above.
              </span>
            )}
            <span style={{ flex: 1 }} />
            {ctx.meId && !mine && word("\u2691", () => ctx.onReport(c.id), undefined, "Report")}
            {ctx.isMod &&
              (removed
                ? word("restore", () => ctx.onRestore(c.id), "rgba(34,197,94,.6)")
                : word("remove", () => ctx.onRemove(c.id), "rgba(239,68,68,.6)"))}
            {mine && !removed && word("delete", () => ctx.onDelete(c.id), "rgba(239,68,68,.4)")}
          </div>

          {replying && (
            <div style={{ marginTop: 10 }}>
              <MarkdownComposer
                value={draft}
                onChange={setDraft}
                autoFocus
                minimal
                rows={3}
                maxLength={5000}
                placeholder={"Reply to " + c.authorName + "..."}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
                  if (e.key !== "Escape") return;
                  // The box's own: it doesn't close the story behind it too.
                  e.preventDefault();
                  setReplying(false);
                }}
              />
              <SendRow
                label={sending ? "Posting..." : "Reply"}
                ready={!!draft.trim() && !sending}
                note={note}
                onSend={() => void send()}
                onCancel={() => {
                  setReplying(false);
                  setDraft("");
                  setNote("");
                }}
              />
            </div>
          )}
        </div>
      </div>

      {answers}
    </div>
  );
}
