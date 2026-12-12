import type { BlogPostRow } from "./blogPosts";

export type BlogPostsQuery = {
  q?: string;
  tag?: string;
  category?: string | string[];
  featured?: boolean;
  sort?: "recent" | "views";
  offset?: number;
  limit?: number;
};

const TIMEOUT_MS = 12000;
const RETRY_DELAY_MS = 1200;

function buildUrl(query: BlogPostsQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.tag) params.set("tag", query.tag);
  if (query.category) {
    params.set("category", Array.isArray(query.category) ? query.category.join(",") : query.category);
  }
  if (query.featured) params.set("featured", "1");
  if (query.sort && query.sort !== "recent") params.set("sort", query.sort);
  if (query.offset) params.set("offset", String(query.offset));
  if (query.limit) params.set("limit", String(query.limit));
  const qs = params.toString();
  return qs ? `/api/blog/posts?${qs}` : "/api/blog/posts";
}

async function fetchOnce(url: string): Promise<BlogPostRow[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Blog posts request failed (${res.status})`);
    const body = (await res.json()) as { posts?: BlogPostRow[] };
    if (!Array.isArray(body.posts)) throw new Error("Unexpected blog posts response");
    return body.posts;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Loads published posts from our own /api/blog/posts. Times out instead of
 * spinning forever and retries once on its own before giving up, so a brief
 * network blip doesn't show visitors an error. Throws if both attempts fail;
 * callers show a "Try again" state rather than "No posts".
 */
export async function fetchBlogPosts(query: BlogPostsQuery = {}): Promise<BlogPostRow[]> {
  const url = buildUrl(query);
  try {
    return await fetchOnce(url);
  } catch (firstError) {
    console.warn("[blog] load failed, retrying once:", firstError);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return fetchOnce(url);
  }
}
