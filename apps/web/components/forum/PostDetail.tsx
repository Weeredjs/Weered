"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useWeered } from "../WeeredProvider";
import { timeAgo, CATEGORY_CONFIG, FONT } from "./ForumHelpers";
import Markdown from "./Markdown";
import { avatarFill } from "../../lib/avatarColor";
import { useUserHover } from "../UserHoverCard";
import { useOverlay } from "../overlays/OverlayProvider";
import { weeredConfirm } from "../../lib/confirm";
import { weeredForumReport } from "../../lib/forumReport";
import AuthorBadge, { type Author } from "./AuthorBadge";
import CommentNode, { Edited } from "./CommentNode";
import EditWords from "./EditWords";
import CouldntLoad from "./CouldntLoad";
import { ask, press, useForumThread } from "./useForumThread";
import MarkdownComposer from "./MarkdownComposer";
import LinkPreviewCard from "../LinkPreviewCard";
import { previewUrls } from "../../lib/forumLinks";
import { whyNot } from "../../lib/forumWhy";
import { forumPath, reportsPath, threadPath } from "../../lib/forumPath";
import { memberOf } from "../../lib/hasAccount";
import JoinIn from "./JoinIn";

type Post = {
  id: string;
  title: string;
  body: string;
  category: string;
  authorId: string;
  authorName: string;
  pinned: boolean;
  locked: boolean;
  score: number;
  commentCount: number;
  createdAt: string;
  lobbyId?: string | null;
  editedAt?: string | null;
  removedAt?: string | null;
  removedById?: string | null;
  removeReason?: string | null;
  author: Author;
  myVote: number;
};

export default function PostDetail({
  postId,
  embedded = false,
  onGone,
}: {
  postId: string;
  embedded?: boolean;
  /** Where to go once it's deleted, when it opened over a list. */
  onGone?: () => void;
}) {
  // Inside a lobby the thread is the whole centre column, so it gets the column.
  // 780px is a reading measure for the standalone /forum/[postId] page, where
  // nothing else is on screen; in a lobby it just leaves two dead gutters either
  // side of the part people actually type in.
  const shell: React.CSSProperties = embedded
    ? { maxWidth: "none", margin: 0, padding: "0 0 24px" }
    : { maxWidth: 780, margin: "0 auto" };
  // Reply All's pane, on a page of its own (components/office/lookCss.ts).
  const pane = embedded ? undefined : "ofc-pane";
  const router = useRouter();
  const w: any = useWeered();
  const me = memberOf<any>(w?.me);
  const { replaceTop } = useOverlay();

  const {
    openHover,
    scheduleClose: hoverClose,
    card: hoverCard,
  } = useUserHover({
    onViewProfile: (id) => replaceTop("profile", { userId: id }),
    onMessage: (id, name) => {
      try {
        window.dispatchEvent(
          new CustomEvent("weered:dock:open", { detail: { mode: "dm", peer: { id, name } } }),
        );
      } catch {}
    },
  });

  const { post, setPost, comments, isMod, loading, offline, shut, load, say, nodeCtx } =
    useForumThread<Post>(postId, {
      onCount: (by) =>
        setPost((prev) =>
          prev ? { ...prev, commentCount: Math.max(0, prev.commentCount + by) } : prev,
        ),
    });
  const [commentBody, setCommentBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);

  async function handlePostVote(value: number) {
    const data = await press(`/forum/posts/${postId}/vote`, { value });
    if (data) setPost((prev) => (prev ? { ...prev, score: data.score, myVote: value } : prev));
  }

  async function handleComment() {
    if (!commentBody.trim()) return;
    setSubmitting(true);
    const why = await say(commentBody.trim());
    if (why === null) setCommentBody("");
    setNote(why || "");
    setSubmitting(false);
  }

  async function handleEdit(to: { title?: string; body: string }) {
    const data = await ask(`/forum/posts/${postId}`, "PATCH", to);
    if (!data?.ok) return whyNot(data);
    const { title, body, editedAt, removedAt } = data.post;
    setPost((prev) => (prev ? { ...prev, title, body, editedAt, removedAt } : prev));
    return null;
  }

  /** A moderator's button on the post: what it does shows once it's read again. */
  async function moderate(what: string, body: object = {}) {
    if (await press(`/forum/posts/${postId}/${what}`, body)) void load();
  }
  function handleRemovePost() {
    const reason = window.prompt("Removal reason (visible in audit log):", "");
    if (reason !== null) void moderate("remove", { reason });
  }
  async function handleReportPost() {
    await weeredForumReport({ postId });
  }
  async function handleDeletePost() {
    const ok = await weeredConfirm({
      title: "Delete this post?",
      body: "Comments and votes go with it. Can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    if (await press(`/forum/posts/${postId}`, undefined, "DELETE")) (onGone || leave)();
  }
  const leave = () => router.push(forumPath(post?.lobbyId));
  const ctx = {
    ...nodeCtx(me?.id || null, !!post?.locked, { openHover, hoverClose }),
    // This page's address when it names the thread; beside a room it doesn't.
    linkTo: (id: string) => {
      const here = window.location.href.split("#")[0];
      const at = window.location.origin + threadPath(postId, post?.lobbyId);
      return `${here.includes(postId) ? here : at}#c-${id}`;
    },
  };

  // On Reply All a thread is read on its floor, whoever linked to this page.
  const home = post && !embedded ? threadPath(post.id, post.lobbyId) : "";
  const moving = home.startsWith("/lobby/");
  useEffect(() => {
    if (moving) router.replace(home + window.location.hash);
  }, [moving, home, router]);

  if (loading || moving)
    return (
      <div
        className={pane}
        style={{ ...shell, padding: shell.padding ?? "20px 16px", fontFamily: FONT }}
      >
        {[90, 40, 100, 100, 80, 100].map((w, i) => (
          <div
            key={i}
            style={{
              height: i === 0 ? 24 : 14,
              width: `${w}%`,
              borderRadius: 4,
              background: "rgba(255,255,255,.04)",
              marginBottom: 10,
              animation: `shimmer 1.5s ease-in-out ${i * 0.1}s infinite`,
            }}
          />
        ))}
        <style>{`@keyframes shimmer{0%,100%{opacity:0.3}50%{opacity:0.6}}`}</style>
      </div>
    );

  if (!post && offline)
    return (
      <div className={pane} style={shell}>
        <CouldntLoad what="this post" again={load} />
      </div>
    );
  if (!post) {
    const btn: React.CSSProperties = {
      display: "inline-block",
      margin: "12px 4px 0",
      padding: "8px 16px",
      borderRadius: 8,
      background: "rgba(255,255,255,.06)",
      border: "1px solid rgba(255,255,255,.1)",
      color: "rgba(255,255,255,.85)",
      fontSize: 12,
      fontWeight: 700,
      cursor: "pointer",
      fontFamily: "inherit",
      textDecoration: "none",
    };
    return (
      <div
        className={pane}
        style={{
          ...shell,
          padding: embedded ? "24px 0" : "40px 16px",
          textAlign: "center",
          fontFamily: FONT,
        }}
      >
        <div style={{ fontSize: 14, opacity: 0.75 }}>
          {shut ? `This post is for members of ${shut.name}.` : "This post isn't here any more."}
        </div>
        {shut && (
          <Link href={`/lobby/${encodeURIComponent(shut.id)}`} style={btn}>
            See how to join
          </Link>
        )}
        <button onClick={onGone || leave} style={btn}>
          Back to Forum
        </button>
      </div>
    );
  }

  const cat = CATEGORY_CONFIG[post.category];

  return (
    <div
      style={{
        ...shell,
        padding: embedded ? "0 0 24px" : "20px 16px 60px",
        fontFamily: FONT,
        height: embedded ? undefined : "100%",
        overflow: embedded ? undefined : "auto",
      }}
    >
      {!embedded && (
        <button
          onClick={leave}
          style={{
            background: "none",
            border: "none",
            color: "var(--weered-accent-2, #a78bfa)",
            fontSize: 12,
            cursor: "pointer",
            fontFamily: "inherit",
            padding: 0,
            marginBottom: 16,
          }}
        >
          &larr; Back to Forum
        </button>
      )}

      <div
        style={{
          display: "flex",
          gap: 12,
          padding: "16px 18px",
          borderRadius: 12,
          background: "rgba(255,255,255,.025)",
          border: `1px solid ${post.pinned ? "rgba(245,158,11,.2)" : "rgba(255,255,255,.06)"}`,
          marginBottom: 20,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 2,
            flexShrink: 0,
            width: 40,
          }}
        >
          <button
            className="weered-vote"
            onClick={() => handlePostVote(post.myVote === 1 ? 0 : 1)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 4,
              color:
                post.myVote === 1 ? "var(--weered-accent-2, #a78bfa)" : "rgba(255,255,255,.25)",
              fontSize: 16,
            }}
          >
            &#9650;
          </button>
          <span
            style={{
              fontSize: 14,
              fontWeight: 900,
              color:
                post.score > 0
                  ? "var(--weered-accent-2, #a78bfa)"
                  : post.score < 0
                    ? "#ef4444"
                    : "rgba(255,255,255,.4)",
            }}
          >
            {post.score}
          </span>
          <button
            className="weered-vote"
            onClick={() => handlePostVote(post.myVote === -1 ? 0 : -1)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 4,
              color: post.myVote === -1 ? "#ef4444" : "rgba(255,255,255,.25)",
              fontSize: 16,
            }}
          >
            &#9660;
          </button>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "wrap",
              marginBottom: 8,
            }}
          >
            {post.pinned && (
              <span style={{ fontSize: 9, color: "#f59e0b", fontWeight: 800 }}>
                &#128204; PINNED
              </span>
            )}
            {post.locked && (
              <span style={{ fontSize: 9, color: "#ef4444", fontWeight: 800 }}>
                &#128274; LOCKED
              </span>
            )}
            {cat && (
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 4,
                  background: cat.bg,
                  color: cat.color,
                  border: `1px solid ${cat.color}30`,
                }}
              >
                {cat.label}
              </span>
            )}
          </div>
          {/* A rule that takes posts down unsaid ("Shadow remove") promises its
              author isn't told. */}
          {post.removedAt && (isMod || !/^Auto-mod:/.test(post.removeReason || "")) && (
            <div role="status" style={{ fontSize: 12, color: "#fca5a5", marginBottom: 8 }}>
              {post.removedById === post.authorId
                ? "Its author deleted this. It's kept for the report on it."
                : isMod
                  ? "Taken down."
                  : "A moderator took this down. Only you and the moderators can see it."}
              {post.removeReason ? ` Reason: ${post.removeReason}` : ""}
            </div>
          )}
          {!editing && (
            <h1
              style={{
                fontSize: 20,
                fontWeight: 900,
                lineHeight: 1.3,
                margin: "0 0 10px",
                letterSpacing: "-0.2px",
              }}
            >
              {post.title}
            </h1>
          )}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "2px 8px",
              marginBottom: 14,
            }}
          >
            <AuthorBadge
              name={post.authorName}
              author={post.author}
              authorId={post.authorId}
              onHoverEnter={(e) =>
                openHover(post.authorId, post.authorName, e.currentTarget as HTMLElement)
              }
              onHoverLeave={() => hoverClose(160)}
            />
            <span style={{ fontSize: 10, opacity: 0.35 }}>&middot; {timeAgo(post.createdAt)}</span>
            <Edited at={post.editedAt} />
          </div>
          {editing ? (
            <EditWords
              title={post.title}
              body={post.body}
              onSave={handleEdit}
              onClose={() => setEditing(false)}
            />
          ) : (
            <>
              <Markdown
                text={post.body}
                style={{
                  fontSize: 13.5,
                  lineHeight: 1.75,
                  color: "rgba(229,231,235,.78)",
                  wordBreak: "break-word",
                }}
              />
              {previewUrls(post.body).map((u) => (
                <LinkPreviewCard key={u} url={u} />
              ))}
            </>
          )}

          {me && !editing && (
            <div
              style={{
                display: "flex",
                gap: 6,
                marginTop: 16,
                paddingTop: 12,
                borderTop: "1px solid rgba(255,255,255,.06)",
                flexWrap: "wrap",
              }}
            >
              {isMod && (
                <>
                  <button
                    onClick={() => void moderate("pin", { pinned: !post.pinned })}
                    style={modBtn}
                  >
                    {post.pinned ? "Unpin" : "Pin"}
                  </button>
                  <button
                    onClick={() => void moderate(post.locked ? "unlock" : "lock")}
                    style={modBtn}
                  >
                    {post.locked ? "Unlock" : "Lock"}
                  </button>
                  {post.removedAt && post.removedById !== post.authorId && (
                    <button onClick={() => void moderate("restore")} style={modBtn}>
                      Restore
                    </button>
                  )}
                  {!post.removedAt && (
                    <button
                      onClick={handleRemovePost}
                      style={{
                        ...modBtn,
                        color: "rgba(239,68,68,.7)",
                        borderColor: "rgba(239,68,68,.2)",
                      }}
                    >
                      Remove
                    </button>
                  )}
                  <button onClick={() => router.push(reportsPath(post.lobbyId))} style={modBtn}>
                    View reports
                  </button>
                </>
              )}
              {post.authorId === me.id && !post.locked && !post.removedAt && (
                <button onClick={() => setEditing(true)} style={modBtn}>
                  Edit
                </button>
              )}
              {post.authorId === me.id && !post.removedAt && (
                <button
                  onClick={handleDeletePost}
                  style={{
                    ...modBtn,
                    color: "rgba(239,68,68,.7)",
                    borderColor: "rgba(239,68,68,.2)",
                  }}
                >
                  Delete
                </button>
              )}
              {me.id !== post.authorId && (
                <button onClick={handleReportPost} style={{ ...modBtn, marginLeft: "auto" }}>
                  &#9873; Report
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        style={{
          fontSize: 11,
          fontWeight: 800,
          opacity: 0.4,
          letterSpacing: "1px",
          textTransform: "uppercase",
          marginBottom: 12,
        }}
      >
        {post.commentCount} Comment{post.commentCount !== 1 ? "s" : ""}
      </div>

      {me && !post.locked ? (
        <div
          style={{
            display: "flex",
            gap: 10,
            marginBottom: 20,
            padding: "12px 14px",
            borderRadius: 10,
            background: "rgba(255,255,255,.02)",
            border: "1px solid rgba(255,255,255,.06)",
          }}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              flexShrink: 0,
              background: avatarFill(!!me?.avatar, me?.name || "", true, me?.avatarColor),
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 12,
              fontWeight: 900,
              color: "#fff",
            }}
          >
            {me?.avatar ? (
              <img
                src={me.avatar}
                alt={(me?.name || "User") + " avatar"}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              (me?.name || "?")[0]?.toUpperCase()
            )}
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <MarkdownComposer
              value={commentBody}
              onChange={setCommentBody}
              placeholder="Write a comment... drag or paste an image"
              maxLength={5000}
              rows={3}
              minimal
            />
            <div
              style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8 }}
            >
              {note && (
                <span role="status" style={{ marginRight: "auto", fontSize: 11, color: "#f87171" }}>
                  {note}
                </span>
              )}
              <button
                onClick={handleComment}
                disabled={submitting || !commentBody.trim()}
                style={{
                  padding: "6px 14px",
                  borderRadius: 8,
                  border: "1px solid var(--weered-border2, rgba(124,58,237,.35))",
                  background: "var(--weered-accent-bg, rgba(124,58,237,.25))",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "inherit",
                  opacity: submitting || !commentBody.trim() ? 0.4 : 1,
                }}
              >
                {submitting ? "Posting..." : "Reply"}
              </button>
            </div>
          </div>
        </div>
      ) : post.locked ? (
        <div
          style={{
            padding: "12px 16px",
            borderRadius: 10,
            background: "rgba(239,68,68,.06)",
            border: "1px solid rgba(239,68,68,.15)",
            fontSize: 12,
            opacity: 0.5,
            marginBottom: 20,
          }}
        >
          This post is locked. No new comments can be added.
        </div>
      ) : (
        <div style={{ fontSize: 12, color: "rgba(229,231,235,.7)", marginBottom: 20 }}>
          <JoinIn guest={!!w?.me?.isGuest}>to join in.</JoinIn>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {comments.map((c) => (
          <CommentNode key={c.id} c={c} ctx={ctx} />
        ))}

        {comments.length === 0 && (
          <div style={{ textAlign: "center", padding: "28px 0", fontSize: 12 }}>
            <div style={{ fontWeight: 700, color: "rgba(243,244,246,.65)" }}>No replies yet.</div>
            <div style={{ marginTop: 2, color: "rgba(148,163,184,.5)" }}>
              Be the first voice on this thread.
            </div>
          </div>
        )}
      </div>
      {hoverCard}
    </div>
  );
}

const modBtn: React.CSSProperties = {
  padding: "4px 10px",
  borderRadius: 6,
  border: "1px solid rgba(255,255,255,.1)",
  background: "rgba(255,255,255,.04)",
  color: "rgba(255,255,255,.5)",
  fontSize: 10,
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "inherit",
};
