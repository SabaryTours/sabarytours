import type { BlogCardPost } from "../components/BlogPostCard";
import { resolveBlogImageUrl } from "./blogImages";
import { normalizeBlogTags } from "./blogTags";

/** Columns needed to render a blog card (no article body). */
export const BLOG_CARD_COLUMNS =
  "id, slug, title, image_url, view_count, comment_count, tags, category, summary, created_at";

export type BlogPostRow = Record<string, unknown>;

export function mapBlogCardRow(row: BlogPostRow): BlogCardPost {
  const slug = typeof row.slug === "string" ? row.slug : "";
  return {
    id: String(row.id),
    slug,
    title: typeof row.title === "string" ? row.title : "",
    image: resolveBlogImageUrl(typeof row.image_url === "string" ? row.image_url : null, slug),
    views: typeof row.view_count === "number" ? row.view_count : 0,
    comments: typeof row.comment_count === "number" ? row.comment_count : 0,
    tags: normalizeBlogTags(Array.isArray(row.tags) ? row.tags.filter(Boolean) : []),
    category: typeof row.category === "string" ? row.category : null,
    excerpt: typeof row.summary === "string" ? row.summary.trim() : "",
  };
}
