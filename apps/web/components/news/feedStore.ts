"use client";

// The front pages' stories as this page has them: Reply All's news and the
// gaming news on Weered's Home, each read once however many panels show it.

import {
  loadFeed,
  sameStory,
  type Feed,
  type FeedName,
  type Story,
  type StoryTalk,
} from "@/lib/newsFeed";
import { makeStore, useStore, type Store } from "@/lib/sharedStore";

const feedStores: Record<FeedName, Store<Feed>> = {
  top: makeStore<Feed>(),
  benefits: makeStore<Feed>(),
  gaming: makeStore<Feed>(),
};
const feedLoads: Record<FeedName, () => Promise<Feed | null>> = {
  top: () => loadFeed("top"),
  benefits: () => loadFeed("benefits"),
  gaming: () => loadFeed("gaming"),
};

/** The front page's stories, refreshed every two minutes. Null until first
 *  read. One feed per component: give it a key when the feed can change. */
export function useNewsFeed(of: FeedName): Feed | null {
  return useStore(feedStores[of], feedLoads[of], 2 * 60_000, false);
}

/** Ask again now: someone here has just said something. */
export function refreshFeed(of: FeedName): void {
  const store = feedStores[of];
  void (store.loading || Promise.resolve()).then(() => store.refresh?.());
}

function put(of: FeedName, change: (was: Feed) => Feed): void {
  const store = feedStores[of];
  if (!store.value) return;
  store.value = change(store.value);
  for (const s of store.subs) s(store.value);
}

/** Put a story's new counts on the page before the next read. */
export function setTalk(of: FeedName, story: Story, thread: StoryTalk): void {
  put(of, (was) => ({
    ...was,
    stories: was.stories.map((s) =>
      s.links.some((l) => story.links.includes(l)) ? { ...s, thread } : s,
    ),
  }));
}

/** A moderator took it off: it leaves their own page now. */
export function dropStory(of: FeedName, story: Story): void {
  put(of, (was) => ({
    ...was,
    stories: was.stories.filter((s) => !sameStory(s, story)),
    off: [...(was.off || []), ...story.links],
  }));
}
