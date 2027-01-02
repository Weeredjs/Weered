"use client";

import { isProHost } from "../../lib/officeFloors";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useWeered } from "../WeeredProvider";
import { timeAgo, CATEGORY_CONFIG, TIER_COLORS, FONT } from "./ForumHelpers";
import { apiFetch } from "../../lib/api";
import { avatarBg } from "../../lib/avatarColor";
import { weeredForumReport } from "../../lib/forumReport";
import { memberOf } from "../../lib/hasAccount";
import { onActivate } from "@/lib/a11y";
import { useWords } from "@/lib/floorWords";
import PostDetail from "./PostDetail";
import CouldntLoad from "./CouldntLoad";
import { ask, press } from "./useForumThread";
import { forMembers, whyNot } from "../../lib/forumWhy";
import MarkdownComposer from "./MarkdownComposer";
import StartggCard from "../StartggCard";
import SectionSidebar, { SectionManageModal, type Section } from "./ForumSections";
import { ForumViewToggle, PostCardPreview, PostThumb, useForumView } from "./PostPreview";
import { sizedImage } from "../../lib/sizedImage";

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
  sectionId?: string | null;
  tags?: any;
  author: {
    name: string;
    avatar?: string;
    avatarColor?: string;
    tier?: string;
    globalRole?: string;
  } | null;
  myVote: number;
  lobby?: { id: string; name: string; logoUrl?: string | null; accentColor?: string | null } | null;
  /** The card's opening words and first picture (api lib/forumPreview.ts). */
  preview?: string;
  image?: string | null;
};

type SearchResults = {
  posts: any[];
  comments: any[];
};

const SORTS = [
  { id: "hot", label: "Hot" },
  { id: "new", label: "New" },
  { id: "top", label: "Top" },
];

const CATS = [
  { id: "", label: "All" },
  { id: "BUG_REPORT", label: "Bugs" },
  { id: "FEATURE_REQUEST", label: "Features" },
  { id: "DISCUSSION", label: "Discussion" },
  { id: "ANNOUNCEMENT", label: "News" },
];

export default function ForumPage({
  lobbyId,
  lobbyName,
  matchSection,
  inPlace,
}: {
  lobbyId?: string;
  lobbyName?: string;
  /** A room's name: open the community's section of the same name, if it has
   *  one. */
  matchSection?: string;
  /** A thread opens inside this panel and the address stays as it is: on a
   *  Reply All floor `?view=feed` would take the page off the floor itself. */
  inPlace?: boolean;
} = {}) {
  const embedded = !!lobbyId;
  const router = useRouter();
  // Inside a lobby a thread opens IN PLACE. Routing to /forum/<id> leaves the
  // lobby entirely: the scoped rail reverts to platform navigation and the
  // reskin disappears, so reading a notice dumps a member out of the community
  // they were standing in. `?post=` keeps them here and keeps the URL
  // shareable, and browser back still works because it is a real navigation.
  const urlPostId = useSearchParams()?.get("post") || null;
  const [herePostId, setHerePostId] = useState<string | null>(null);
  const openPostId = inPlace ? herePostId : urlPostId;
  const openPost = (id: string) => {
    if (inPlace) return setHerePostId(id);
    if (!embedded) return router.push(`/forum/${id}`);
    const sp = new URLSearchParams(window.location.search);
    sp.set("view", "feed");
    sp.set("post", id);
    router.push(`${window.location.pathname}?${sp.toString()}`);
  };
  const closePost = () => {
    if (inPlace) return setHerePostId(null);
    const sp = new URLSearchParams(window.location.search);
    sp.delete("post");
    router.push(`${window.location.pathname}?${sp.toString()}`);
  };
  const w: any = useWeered();
  const me = memberOf<any>(w?.me);
  // Who may change the sections is the server's to say (api routes/forum.ts).
  const [canManageSections, setCanManageSections] = useState(false);

  const say = useWords();
  const [posts, setPosts] = useState<Post[]>([]);
  const [view, setView] = useForumView();
  const [sort, setSort] = useState("hot");
  const [category, setCategory] = useState("");
  const [sectionId, setSectionId] = useState("");
  const autoPicked = useRef(false);
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [shut, setShut] = useState(false); // for its members, and they aren't one
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [postCat, setPostCat] = useState("DISCUSSION");
  const [postSection, setPostSection] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState("");

  const [searchQ, setSearchQ] = useState("");
  const [searchActive, setSearchActive] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);

  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lobbyFilter, setLobbyFilter] = useState<{ id: string; name: string } | null>(null);

  const loadSections = useCallback(async () => {
    if (!lobbyId) {
      setSections([]);
      return;
    }
    const data = await apiFetch<any>(`/forum/sections?lobbyId=${encodeURIComponent(lobbyId)}`, {
      silent: true,
    });
    if (data?.ok) {
      const list: Section[] = data.sections || [];
      setSections(list);
      setCanManageSections(!!data.canManage);
      // Once: the room's own section, e.g. the "Bug Reports" room opens the
      // Bug Reports threads. Picking another section afterwards is the reader's.
      if (matchSection && !autoPicked.current) {
        autoPicked.current = true;
        const key = (v: string) =>
          v
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .trim();
        const want = key(matchSection);
        const hit =
          list.find(
            (x: any) => key(String(x.name || "")) === want || key(String(x.slug || "")) === want,
          ) ||
          list.find((x: any) => {
            const n = key(String(x.name || ""));
            return n.length >= 4 && (want.includes(n) || n.includes(want));
          });
        if (hit) setSectionId(hit.id);
      }
    }
  }, [lobbyId, matchSection]);

  const load = useCallback(async () => {
    let params = `sort=${sort}&limit=25`;
    if (sectionId) params += `&sectionId=${encodeURIComponent(sectionId)}`;
    if (category && !sectionId) params += `&category=${category}`;
    const effLobby = lobbyId || lobbyFilter?.id;
    if (effLobby) params += `&lobbyId=${encodeURIComponent(effLobby)}`;
    const data = await ask(`/forum/posts?${params}`);
    setOffline(!data);
    setShut(forMembers(data));
    if (data?.ok || forMembers(data)) setPosts(data.posts || []);
    setLoading(false);
  }, [sort, category, sectionId, lobbyId, lobbyFilter]);

  useEffect(() => {
    void loadSections();
  }, [loadSections]);
  // A thread opens over the list. What was changed, deleted or said in it
  // shows when it closes: the list is read again, under the one on screen.
  const reading = embedded && !!openPostId;
  const wasReading = useRef(false);
  useEffect(() => {
    if (reading) {
      wasReading.current = true;
      return;
    }
    const back = wasReading.current;
    wasReading.current = false;
    if (searchActive) {
      if (back) void runSearch(searchQ);
      return;
    }
    if (!back) setLoading(true);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, searchActive, reading]);

  async function runSearch(q: string) {
    if (!q.trim() || q.trim().length < 2) {
      setSearchActive(false);
      setSearchResults(null);
      return;
    }
    setSearchActive(true);
    setSearching(true);
    let path = `/forum/search?q=${encodeURIComponent(q.trim())}`;
    if (lobbyId) path += `&lobbyId=${encodeURIComponent(lobbyId)}`;
    const data = await apiFetch<any>(path);
    if (data?.ok) setSearchResults(data.results || { posts: [], comments: [] });
    setSearching(false);
  }

  function clearSearch() {
    setSearchQ("");
    setSearchActive(false);
    setSearchResults(null);
  }

  async function handleVote(postId: string, value: number) {
    const data = await press(`/forum/posts/${postId}/vote`, { value });
    if (data) {
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, score: data.score, myVote: value } : p)),
      );
    }
  }

  async function handleSubmit() {
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);
    const data = await ask("/forum/posts", "POST", {
      title: title.trim(),
      body: body.trim(),
      category: postCat,
      lobbyId: lobbyId || undefined,
      sectionId: postSection || undefined,
      tags,
    });
    setNote(data?.ok ? "" : whyNot(data));
    if (data?.ok) {
      setComposing(false);
      setTitle("");
      setBody("");
      setPostCat("DISCUSSION");
      setPostSection("");
      setTagsInput("");
      void load();
      void loadSections();
    }
    setSubmitting(false);
  }

  const activeSection = useMemo(
    () => sections.find((s) => s.id === sectionId) || null,
    [sections, sectionId],
  );

  function selectSection(id: string) {
    setSectionId(id);
    setCategory("");
    setDrawerOpen(false);
    if (searchActive) clearSearch();
  }

  return reading ? (
    <div style={{ height: "100%", overflow: "auto", fontFamily: FONT, padding: "12px 14px 40px" }}>
      <button
        type="button"
        onClick={closePost}
        className="weered-btn"
        style={{ marginBottom: 12, fontSize: 12, padding: "6px 12px" }}
      >
        &larr; {lobbyName || "Back"}
      </button>
      <PostDetail
        postId={openPostId}
        embedded
        onGone={() => {
          setPosts((prev) => prev.filter((p) => p.id !== openPostId));
          closePost();
        }}
      />
    </div>
  ) : (
    <div
      style={{
        display: "flex",
        maxWidth: embedded ? undefined : 1100,
        margin: embedded ? 0 : "0 auto",
        fontFamily: FONT,
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* In a floor's module, a forum with no sections skips the empty list. */}
      {embedded && !(inPlace && sections.length === 0) && (
        <SectionSidebar
          sections={sections}
          activeId={sectionId}
          onSelect={selectSection}
          canManage={canManageSections}
          onManage={() => {
            setEditingSection(null);
            setSectionModalOpen(true);
          }}
          drawerOpen={drawerOpen}
          onCloseDrawer={() => setDrawerOpen(false)}
        />
      )}

      <div
        style={{
          flex: 1,
          minWidth: 0,
          padding: embedded ? "12px 14px 40px" : "20px 16px 60px",
          overflow: "auto",
          scrollbarWidth: "thin",
          scrollbarColor: "rgba(255,255,255,.08) transparent",
        }}
      >
        {/* start.gg: next tournament, live stream queue and recent results.
            Renders nothing until a lobby admin links a reference. */}
        {embedded && lobbyId && <StartggCard lobbyId={lobbyId} />}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: embedded ? 12 : 20,
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            {embedded && (
              <button
                onClick={() => setDrawerOpen(true)}
                title="Sections"
                className="forum-mobile-only"
                style={{
                  display: "none",
                  padding: "6px 10px",
                  borderRadius: 6,
                  background: "rgba(255,255,255,.05)",
                  border: "1px solid rgba(255,255,255,.08)",
                  color: "#fff",
                  fontSize: 12,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                &#9776;
              </button>
            )}
            <div style={{ minWidth: 0 }}>
              <h1
                style={{
                  fontSize: embedded ? 15 : 22,
                  fontWeight: 900,
                  margin: 0,
                  letterSpacing: "-0.3px",
                }}
              >
                {embedded
                  ? activeSection
                    ? `${activeSection.icon || ""} ${activeSection.name}`.trim()
                    : lobbyName
                      ? `${lobbyName} forum`
                      : "Forum"
                  : "Forum"}
              </h1>
              {!embedded && (
                <div style={{ fontSize: 11, opacity: 0.35, marginTop: 2 }}>
                  Bug reports, feature requests, and community discussion
                </div>
              )}
              {embedded && activeSection?.description && (
                <div style={{ fontSize: 11, opacity: 0.45, marginTop: 2 }}>
                  {activeSection.description}
                </div>
              )}
            </div>
          </div>
          {me && (
            <button
              onClick={() => {
                setComposing(true);
                if (sectionId) setPostSection(sectionId);
              }}
              style={{
                padding: "8px 16px",
                borderRadius: 8,
                // Outline, not a fill. A solid accent gradient was fine in
                // purple and unreadable the moment a lobby's accent was gold —
                // the label disappeared into the button. The accent now draws
                // the edge and the interior matches the left rail.
                background: "var(--weered-accent-bg, rgba(124,58,237,.14))",
                border: "1px solid var(--weered-accent-1, #7c3aed)",
                color: "var(--weered-text, rgba(243,244,246,.92))",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: "inherit",
                flexShrink: 0,
              }}
            >
              + New Post
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(searchQ);
          }}
          style={{ display: "flex", gap: 6, marginBottom: 12 }}
        >
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder={`Search ${embedded ? say("this community") : "all forum posts"}...`}
            style={{
              flex: 1,
              padding: "8px 12px",
              borderRadius: 8,
              border: "1px solid rgba(255,255,255,.1)",
              background: "rgba(0,0,0,.3)",
              color: "rgba(243,244,246,.92)",
              fontSize: 12,
              outline: "none",
              fontFamily: "inherit",
            }}
          />
          {searchActive && (
            <button
              type="button"
              onClick={clearSearch}
              style={{
                padding: "0 12px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,.08)",
                background: "rgba(255,255,255,.04)",
                color: "rgba(255,255,255,.55)",
                fontSize: 11,
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              Clear
            </button>
          )}
          <button
            type="submit"
            style={{
              padding: "0 14px",
              borderRadius: 8,
              border: "1px solid var(--weered-accent-1, #7c3aed)",
              background: "var(--weered-accent-bg, rgba(124,58,237,.3))",
              color: "var(--weered-text, #fff)",
              fontSize: 11,
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Search
          </button>
        </form>

        <div
          style={{
            display: "flex",
            gap: 12,
            marginBottom: 16,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: 4,
              background: "rgba(255,255,255,.04)",
              borderRadius: 999,
              padding: 3,
            }}
          >
            {SORTS.map((s) => (
              <button
                key={s.id}
                onClick={() => setSort(s.id)}
                style={{
                  padding: "6px 14px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: "pointer",
                  fontFamily: "inherit",
                  background:
                    sort === s.id ? "var(--weered-accent-bg, rgba(124,58,237,.14))" : "transparent",
                  border:
                    sort === s.id
                      ? "1px solid var(--weered-accent-1, #7c3aed)"
                      : "1px solid transparent",
                  color:
                    sort === s.id
                      ? "var(--weered-text, rgba(243,244,246,.92))"
                      : "rgba(255,255,255,.45)",
                  transition: "all 0.15s",
                  boxShadow: sort === s.id ? "0 1px 0 rgba(255,255,255,.05) inset" : "none",
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
          {!embedded && (
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {CATS.map((c) => {
                const cfg = CATEGORY_CONFIG[c.id];
                const active = category === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => setCategory(c.id)}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 6,
                      border: "none",
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      background: active ? cfg?.bg || "rgba(255,255,255,.08)" : "transparent",
                      color: active
                        ? cfg?.color || "rgba(255,255,255,.8)"
                        : "rgba(255,255,255,.35)",
                      transition: "all 0.15s",
                    }}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          )}
          <div style={{ marginLeft: "auto" }}>
            <ForumViewToggle view={view} onChange={setView} />
          </div>
        </div>

        {composing && (
          <div
            style={{
              marginBottom: 16,
              padding: "16px 18px",
              borderRadius: 12,
              background: "rgba(255,255,255,.03)",
              border: "1px solid rgba(255,255,255,.08)",
            }}
          >
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Post title..."
              maxLength={200}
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
            <div style={{ marginBottom: 10 }}>
              <MarkdownComposer
                value={body}
                onChange={setBody}
                placeholder="Write your post... markdown, and drag or paste an image"
                maxLength={10000}
                rows={6}
              />
            </div>
            <input
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags (comma separated, max 8)"
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,.1)",
                background: "rgba(0,0,0,.3)",
                color: "rgba(243,244,246,.92)",
                fontSize: 12,
                outline: "none",
                boxSizing: "border-box",
                fontFamily: "inherit",
                marginBottom: 10,
              }}
            />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                justifyContent: "space-between",
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {embedded && sections.length > 0 ? (
                  <select
                    value={postSection}
                    onChange={(e) => setPostSection(e.target.value)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 6,
                      background: "rgba(0,0,0,.4)",
                      color: "rgba(243,244,246,.92)",
                      border: "1px solid rgba(255,255,255,.1)",
                      fontSize: 11,
                      fontFamily: "inherit",
                      outline: "none",
                    }}
                  >
                    <option value="">No section</option>
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {(s.icon ? s.icon + " " : "") + s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {Object.entries(CATEGORY_CONFIG)
                      // A firm's floor has no Weered bug reports or feature requests.
                      .filter(([id]) => !inPlace || id === "DISCUSSION" || id === "ANNOUNCEMENT")
                      .map(([id, cfg]) => (
                        <button
                          key={id}
                          onClick={() => setPostCat(id)}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 6,
                            border: `1px solid ${postCat === id ? cfg.color + "55" : "rgba(255,255,255,.06)"}`,
                            background: postCat === id ? cfg.bg : "transparent",
                            color: postCat === id ? cfg.color : "rgba(255,255,255,.3)",
                            fontSize: 10,
                            fontWeight: 700,
                            cursor: "pointer",
                            fontFamily: "inherit",
                          }}
                        >
                          {cfg.label}
                        </button>
                      ))}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {note && (
                  <span role="status" style={{ fontSize: 11, color: "#f87171" }}>
                    {note}
                  </span>
                )}
                <button
                  onClick={() => setComposing(false)}
                  style={{
                    padding: "7px 14px",
                    borderRadius: 8,
                    border: "1px solid rgba(255,255,255,.1)",
                    background: "rgba(255,255,255,.04)",
                    color: "rgba(255,255,255,.5)",
                    fontSize: 12,
                    cursor: "pointer",
                    fontFamily: "inherit",
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={submitting || !title.trim() || !body.trim()}
                  style={{
                    padding: "7px 18px",
                    borderRadius: 8,
                    border: "1px solid var(--weered-border2, rgba(124,58,237,.4))",
                    background: "rgba(124,58,237,.3)",
                    color: "#fff",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontFamily: "inherit",
                    opacity: submitting || !title.trim() || !body.trim() ? 0.4 : 1,
                  }}
                >
                  {submitting ? "Posting..." : "Post"}
                </button>
              </div>
            </div>
          </div>
        )}

        {!embedded && lobbyFilter && !searchActive && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              marginBottom: 12,
              padding: "8px 12px",
              borderRadius: 10,
              background: "rgba(124,58,237,.10)",
              border: "1px solid rgba(124,58,237,.28)",
            }}
          >
            <span style={{ fontSize: 12, color: "rgba(226,232,240,.85)" }}>
              Viewing <b style={{ color: "rgba(196,181,253,.95)" }}>{lobbyFilter.name}</b> forum
            </span>
            <button
              onClick={() => setLobbyFilter(null)}
              style={{
                background: "rgba(255,255,255,.06)",
                border: "1px solid rgba(255,255,255,.12)",
                borderRadius: 6,
                color: "rgba(226,232,240,.8)",
                fontSize: 11,
                fontWeight: 700,
                padding: "3px 10px",
                cursor: "pointer",
              }}
            >
              &times; All communities
            </button>
          </div>
        )}
        {searchActive ? (
          <SearchResultsView
            results={searchResults}
            loading={searching}
            query={searchQ}
            onPostClick={openPost}
            sections={sections}
          />
        ) : loading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                style={{
                  height: 72,
                  borderRadius: 10,
                  background: "rgba(255,255,255,.03)",
                  animation: `shimmer 1.5s ease-in-out ${i * 0.1}s infinite`,
                }}
              />
            ))}
            <style>{`@keyframes shimmer{0%,100%{opacity:0.3}50%{opacity:0.6}}`}</style>
          </div>
        ) : offline && posts.length === 0 ? (
          <CouldntLoad what="the forum" again={load} />
        ) : posts.length === 0 ? (
          <div style={{ textAlign: "center", padding: "56px 20px" }}>
            <div style={{ fontSize: 26, marginBottom: 10, opacity: 0.35 }}>&#9998;</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "rgba(243,244,246,.75)" }}>
              {shut ? "Members only." : "The board's empty."}
            </div>
            <div style={{ fontSize: 12, marginTop: 4, color: "rgba(148,163,184,.55)" }}>
              {shut ? "Join first, then it's yours to read." : "Post the first thread. Someone will pile in."}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {posts.map((post) => {
              const cat = CATEGORY_CONFIG[post.category];
              const tierColor = TIER_COLORS[post.author?.tier || "INNOCENT"] || "#94a3b8";
              const aColor = post.author?.avatarColor || avatarBg(post.authorName);
              const sec = post.sectionId ? sections.find((s) => s.id === post.sectionId) : null;
              const tagList: string[] = Array.isArray(post.tags)
                ? post.tags.filter((t: any) => typeof t === "string")
                : [];
              return (
                <div
                  key={post.id}
                  style={{
                    display: "flex",
                    gap: 10,
                    padding: "12px 14px",
                    borderRadius: 10,
                    background: "rgba(255,255,255,.025)",
                    border: `1px solid ${post.pinned ? "rgba(245,158,11,.2)" : "rgba(255,255,255,.06)"}`,
                    cursor: "pointer",
                    transition: "border-color 0.15s, background 0.15s",
                  }}
                  onClick={() => openPost(post.id)}
                  onKeyDown={onActivate(() => openPost(post.id))}
                  tabIndex={0}
                  role="button"
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,.05)";
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,.025)";
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 2,
                      flexShrink: 0,
                      width: 36,
                    }}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <button
                      className="weered-vote"
                      onClick={() => handleVote(post.id, post.myVote === 1 ? 0 : 1)}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        padding: 2,
                        color:
                          post.myVote === 1
                            ? "var(--weered-accent-2, #a78bfa)"
                            : "rgba(255,255,255,.25)",
                        fontSize: 14,
                        lineHeight: 1,
                      }}
                    >
                      &#9650;
                    </button>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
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
                      onClick={() => handleVote(post.id, post.myVote === -1 ? 0 : -1)}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        padding: 2,
                        color: post.myVote === -1 ? "#ef4444" : "rgba(255,255,255,.25)",
                        fontSize: 14,
                        lineHeight: 1,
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
                        marginBottom: 4,
                      }}
                    >
                      {!embedded &&
                        (post.lobby ? (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              setLobbyFilter({ id: post.lobby!.id, name: post.lobby!.name });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.stopPropagation();
                                e.preventDefault();
                                setLobbyFilter({ id: post.lobby!.id, name: post.lobby!.name });
                              }
                            }}
                            role="button"
                            tabIndex={0}
                            title={`View ${post.lobby.name} forum`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontSize: 9,
                              fontWeight: 800,
                              padding: "1px 7px",
                              borderRadius: 999,
                              whiteSpace: "nowrap",
                              cursor: "pointer",
                              background: post.lobby.accentColor
                                ? `${post.lobby.accentColor}1f`
                                : "rgba(124,58,237,.16)",
                              color: post.lobby.accentColor || "rgba(196,181,253,.95)",
                              border: `1px solid ${post.lobby.accentColor ? post.lobby.accentColor + "55" : "var(--weered-border2, rgba(124,58,237,.4))"}`,
                            }}
                          >
                            {post.lobby.logoUrl && (
                              <img
                                src={sizedImage(post.lobby.logoUrl, 32)}
                                loading="lazy"
                                alt=""
                                style={{
                                  width: 12,
                                  height: 12,
                                  borderRadius: "50%",
                                  objectFit: "cover",
                                }}
                              />
                            )}
                            {post.lobby.name}
                          </span>
                        ) : (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              fontSize: 9,
                              fontWeight: 800,
                              padding: "1px 7px",
                              borderRadius: 999,
                              whiteSpace: "nowrap",
                              background: "rgba(124,58,237,.16)",
                              color: "rgba(196,181,253,.95)",
                              border: "1px solid var(--weered-border2, rgba(124,58,237,.4))",
                            }}
                          >
                            Weered
                          </span>
                        ))}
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
                      {sec && (
                        <span
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background: sec.color ? `${sec.color}22` : "rgba(255,255,255,.06)",
                            color: sec.color || "rgba(255,255,255,.7)",
                            border: `1px solid ${sec.color ? sec.color + "30" : "rgba(255,255,255,.06)"}`,
                          }}
                        >
                          {sec.icon ? `${sec.icon} ` : ""}
                          {sec.name}
                        </span>
                      )}
                      {!sec && cat && (
                        <span
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background: cat.bg,
                            color: cat.color,
                            border: `1px solid ${cat.color}30`,
                          }}
                        >
                          {cat.label}
                        </span>
                      )}
                      {tagList.slice(0, 4).map((t) => (
                        <span
                          key={t}
                          style={{
                            fontSize: 9,
                            fontWeight: 600,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background: "rgba(255,255,255,.04)",
                            color: "var(--weered-accent-2, #a78bfa)",
                            border: "1px solid var(--weered-border2, rgba(167,139,250,.18))",
                          }}
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                    <div
                      style={{
                        fontSize: view === "cards" ? 16 : 14,
                        fontWeight: 700,
                        lineHeight: 1.35,
                        marginBottom: 6,
                      }}
                    >
                      {post.title}
                    </div>
                    {view === "cards" && (
                      <PostCardPreview preview={post.preview} image={post.image} />
                    )}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 10,
                        opacity: 0.45,
                      }}
                    >
                      <div
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: "50%",
                          flexShrink: 0,
                          background: post.author?.avatar ? "transparent" : aColor,
                          overflow: "hidden",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 8,
                          fontWeight: 900,
                          color: "#fff",
                        }}
                      >
                        {post.author?.avatar ? (
                          <img
                            src={post.author.avatar}
                            alt={post.authorName + " avatar"}
                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          />
                        ) : (
                          post.authorName[0]?.toUpperCase()
                        )}
                      </div>
                      <span style={{ fontWeight: 600 }}>{post.authorName}</span>
                      {!isProHost() && (
                        <span style={{ color: tierColor, fontWeight: 700, fontSize: 8 }}>
                          {post.author?.tier}
                        </span>
                      )}
                      <span>&middot;</span>
                      <span>{timeAgo(post.createdAt)}</span>
                      <span>&middot;</span>
                      <span>
                        {post.commentCount} comment{post.commentCount !== 1 ? "s" : ""}
                      </span>
                      {me && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void weeredForumReport({ postId: post.id });
                          }}
                          title="Report"
                          style={{
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            color: "rgba(148,163,184,.5)",
                            fontSize: 11,
                            marginLeft: "auto",
                            fontFamily: "inherit",
                            padding: "0 4px",
                          }}
                        >
                          &#9873;
                        </button>
                      )}
                    </div>
                  </div>
                  {view === "compact" && <PostThumb image={post.image} />}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {sectionModalOpen && lobbyId && (
        <SectionManageModal
          lobbyId={lobbyId}
          sections={sections}
          editing={editingSection}
          onClose={() => {
            setSectionModalOpen(false);
            setEditingSection(null);
          }}
          onSaved={() => {
            void loadSections();
          }}
          onEdit={(s) => setEditingSection(s)}
        />
      )}
    </div>
  );
}

function SearchResultsView({
  results,
  loading,
  query,
  onPostClick,
  sections,
}: {
  results: SearchResults | null;
  loading: boolean;
  query: string;
  onPostClick: (postId: string) => void;
  sections: Section[];
}) {
  if (loading)
    return (
      <div style={{ padding: "20px 0", color: "rgba(255,255,255,.5)", fontSize: 12 }}>
        Searching...
      </div>
    );
  if (!results) return null;
  const empty = (results.posts?.length || 0) === 0 && (results.comments?.length || 0) === 0;
  if (empty)
    return (
      <div style={{ textAlign: "center", padding: "40px 20px", color: "rgba(255,255,255,.55)" }}>
        <div style={{ fontSize: 13, fontWeight: 700 }}>No matches for "{query}"</div>
        <div style={{ fontSize: 11, marginTop: 4, opacity: 0.6 }}>
          Try fewer or different words.
        </div>
      </div>
    );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {results.posts?.length > 0 && (
        <div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              opacity: 0.55,
              letterSpacing: 1,
              marginBottom: 6,
            }}
          >
            POSTS
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {results.posts.map((p: any) => {
              const sec = p.sectionId ? sections.find((s) => s.id === p.sectionId) : null;
              return (
                <button
                  key={p.id}
                  onClick={() => onPostClick(p.id)}
                  style={{
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "rgba(255,255,255,.025)",
                    border: "1px solid rgba(255,255,255,.06)",
                    color: "inherit",
                    cursor: "pointer",
                    fontFamily: "inherit",
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{p.title}</div>
                  {sec && (
                    <div style={{ fontSize: 9, opacity: 0.5, marginBottom: 4 }}>
                      {sec.icon} {sec.name}
                    </div>
                  )}
                  <div style={{ fontSize: 11, opacity: 0.65, lineHeight: 1.4 }}>{p.snippet}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {results.comments?.length > 0 && (
        <div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              opacity: 0.55,
              letterSpacing: 1,
              marginBottom: 6,
            }}
          >
            COMMENTS
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {results.comments.map((c: any) => (
              <button
                key={c.id}
                onClick={() => onPostClick(c.postId)}
                style={{
                  textAlign: "left",
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "rgba(255,255,255,.025)",
                  border: "1px solid rgba(255,255,255,.06)",
                  color: "inherit",
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                <div style={{ fontSize: 11, opacity: 0.55, marginBottom: 2 }}>
                  on: {c.postTitle}
                </div>
                <div style={{ fontSize: 12, opacity: 0.85, lineHeight: 1.4 }}>{c.snippet}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
