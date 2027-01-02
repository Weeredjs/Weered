import { Metadata } from "next";
import PostDetail from "../../../components/forum/PostDetail";
import { safeJsonLd } from "@/lib/jsonLd";
import { API_INTERNAL as API } from "@/lib/serverApi";

const SITE = "https://weered.ca";

/** The post, or `gone` when the API says there's none for everyone to read there
 *  (deleted, taken down, for members), which isn't the same as the API not
 *  answering. */
async function fetchPost(postId: string): Promise<{ post: any; gone?: boolean }> {
  try {
    const res = await fetch(`${API}/forum/posts/${encodeURIComponent(postId)}`, {
      next: { revalidate: 300 },
    });
    if (res.status === 404 || res.status === 403) return { post: null, gone: true };
    if (res.ok) {
      const data = await res.json();
      return { post: data.post || data };
    }
  } catch {}
  return { post: null };
}

export async function generateMetadata(props: {
  params: Promise<{ postId: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const { post, gone } = await fetchPost(params.postId);
  const title = post?.title || "Post | Weered Forum";
  const description = post?.body
    ? String(post.body).slice(0, 160).replaceAll("\n", " ")
    : "A discussion on the Weered community forum.";
  return {
    title,
    description,
    openGraph: {
      title: `${title} | Weered Forum`,
      description,
      url: `${SITE}/forum/${params.postId}`,
      type: "article",
    },
    twitter: {
      card: "summary",
      title: `${title} | Weered Forum`,
      description,
    },
    alternates: { canonical: `${SITE}/forum/${params.postId}` },
    // One that's gone, or a thread in a lobby its owner keeps out of search engines.
    ...(gone || post?.noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function ForumPostPage(props: { params: Promise<{ postId: string }> }) {
  const params = await props.params;
  const { post } = await fetchPost(params.postId);
  const url = `${SITE}/forum/${params.postId}`;
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE },
      { "@type": "ListItem", position: 2, name: "Forum", item: `${SITE}/forum` },
      { "@type": "ListItem", position: 3, name: post?.title || "Post", item: url },
    ],
  };
  const posting = post
    ? {
        "@context": "https://schema.org",
        "@type": "DiscussionForumPosting",
        headline: post.title || "Forum post",
        articleBody: post.body || "",
        url,
        datePublished: post.createdAt || undefined,
        dateModified: post.editedAt || post.createdAt || undefined,
        author: post.author?.usernameKey
          ? {
              "@type": "Person",
              name: post.author.usernameKey,
              url: `${SITE}/u/${post.author.usernameKey}`,
            }
          : undefined,
        interactionStatistic: [
          {
            "@type": "InteractionCounter",
            interactionType: "https://schema.org/LikeAction",
            userInteractionCount: Number(post.score || 0),
          },
          {
            "@type": "InteractionCounter",
            interactionType: "https://schema.org/CommentAction",
            userInteractionCount: Number(post.commentCount || 0),
          },
        ],
      }
    : null;
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumb) }}
      />
      {posting && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(posting) }}
        />
      )}
      <PostDetail postId={params.postId} />
    </>
  );
}
