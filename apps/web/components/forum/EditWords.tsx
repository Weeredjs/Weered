"use client";
// Changing what you wrote, where it stands: a comment's words, or a post's title
// and words. What the server refuses is said under the box and stays in it.
import React, { useEffect, useRef, useState } from "react";
import MarkdownComposer from "./MarkdownComposer";
import { META } from "./ForumHelpers";
import { weeredConfirm } from "../../lib/confirm";

/** Under a box you write in: why it didn't go through, Cancel, and the button. */
export function SendRow({
  label,
  ready,
  note,
  onSend,
  onCancel,
}: {
  label: string;
  ready: boolean;
  note?: string;
  onSend: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 8,
        justifyContent: "flex-end",
        alignItems: "center",
        marginTop: 6,
      }}
    >
      {note && (
        <span role="status" style={{ marginRight: "auto", fontSize: 11, color: "#f87171" }}>
          {note}
        </span>
      )}
      <button
        type="button"
        className="weered-comment-act"
        onClick={onCancel}
        style={{ ...META, fontSize: 11 }}
      >
        Cancel
      </button>
      <button
        type="button"
        onClick={onSend}
        disabled={!ready}
        style={{
          background: "var(--weered-accent-bg, rgba(124,58,237,.25))",
          border: "1px solid var(--weered-border2, rgba(124,58,237,.35))",
          borderRadius: 8,
          color: "#fff",
          fontFamily: "inherit",
          fontSize: 11,
          fontWeight: 700,
          padding: "5px 14px",
          cursor: ready ? "pointer" : "default",
          opacity: ready ? 1 : 0.4,
        }}
      >
        {label}
      </button>
    </div>
  );
}

export default function EditWords({
  title,
  body,
  onSave,
  onClose,
}: {
  /** A post has one. */
  title?: string;
  body: string;
  /** Null once it's saved, else why it wasn't. */
  onSave: (to: { title?: string; body: string }) => Promise<string | null>;
  onClose: () => void;
}) {
  const isPost = title !== undefined;
  const [name, setName] = useState(title || "");
  const [words, setWords] = useState(body);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  // Opened at the foot of the page, Save was below it.
  const all = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces: Chrome's scrollIntoView answers with a promise, and React would
    // call whatever an effect returns when the box closes.
    void all.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, []);
  const changed = words.trim() !== body.trim() || name.trim() !== (title || "").trim();
  const ready = !saving && !!words.trim() && (!isPost || !!name.trim());

  async function save() {
    if (!ready) return;
    if (!changed) return onClose();
    setSaving(true);
    const why = await onSave({ ...(isPost ? { title: name.trim() } : {}), body: words.trim() });
    setSaving(false);
    if (why === null) onClose();
    else setNote(why);
  }

  async function leave() {
    if (saving) return;
    if (changed) {
      const drop = await weeredConfirm({
        title: "Drop your changes?",
        confirmLabel: "Drop them",
        cancelLabel: "Keep editing",
        destructive: true,
      });
      if (!drop) return;
    }
    onClose();
  }

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
    if (e.key !== "Escape") return;
    // The box's own: it doesn't also close what the thread is open in.
    e.preventDefault();
    e.stopPropagation();
    void leave();
  };

  return (
    <div ref={all} style={{ marginTop: 2, scrollMargin: 12 }}>
      {isPost && (
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={keys}
          maxLength={200}
          aria-label="Title"
          placeholder="Post title..."
          style={{
            width: "100%",
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid rgba(255,255,255,.1)",
            background: "rgba(0,0,0,.3)",
            color: "rgba(243,244,246,.92)",
            fontSize: 14,
            fontWeight: 700,
            outline: "none",
            boxSizing: "border-box",
            fontFamily: "inherit",
            marginBottom: 10,
          }}
        />
      )}
      <MarkdownComposer
        value={words}
        onChange={setWords}
        autoFocus
        minimal={!isPost}
        rows={isPost ? 8 : 3}
        maxLength={isPost ? 10000 : 5000}
        placeholder={isPost ? "Write your post..." : "Write a comment..."}
        onKeyDown={keys}
      />
      <SendRow
        label={saving ? "Saving..." : "Save"}
        ready={ready}
        note={note}
        onSend={() => void save()}
        onCancel={() => void leave()}
      />
    </div>
  );
}
