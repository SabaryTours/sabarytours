import { NextResponse } from "next/server";
import { createPublicClient } from "../../../utils/supabase/public";
import { BLOG_CARD_COLUMNS } from "../../../lib/blogPosts";

/**
 * Published blog posts for the public blog pages.
 *
 * The blog lists used to query Supabase straight from the visitor's browser.
 * On some devices that request failed (networks or blockers that block
 * supabase.co, an expired login stored in the browser, flaky mobile data) and
 * the page showed "No blogs available". Going through our own domain avoids
 * all of that; the server reads as an anonymous visitor.
 *
 * Responses are cached at Vercel's edge for a minute, so this adds almost no
 * function CPU.
 *
 * Query params (all optional):
 *   q         search in title / summary / content
 *   tag       hashtag (leading # ignored)
 *   category  one category slug, or several separated by commas
 *   featured  "1" → the current featured post only
 *   sort      "recent" (default) | "views"
 *   offset, limit (limit max 200, default 6)
 */
const MAX_LIMIT = 200;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = (params.get("q") || "").trim().slice(0, 100);
  const tag = (params.get("tag") || "").replace(/^#+/, "").trim().slice(0, 60);
  const categories = (params.get("category") || "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 10);
  const featured = params.get("featured") === "1";
  const sort = params.get("sort") === "views" ? "views" : "recent";
  const offset = Math.max(0, Math.floor(Number(params.get("offset")) || 0));
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number(params.get("limit")) || 6)));

  const supabase = createPublicClient();
  let query = supabase.from("posts").select(BLOG_CARD_COLUMNS).eq("status", "published");

  if (featured) {
    query = query
      .eq("is_featured", true)
      .or(`featured_until.is.null,featured_until.gte.${new Date().toISOString()}`)
      .order("featured_until", { ascending: false, nullsFirst: false });
  }
  if (categories.length === 1) query = query.eq("category", categories[0]);
  if (categories.length > 1) query = query.in("category", categories);
  if (tag) query = query.contains("tags", [tag]);
  if (q) {
    // Escape LIKE wildcards and drop characters that break PostgREST's or() syntax.
    const escaped = q.replace(/[%_]/g, "\\$&").replace(/[,()]/g, " ");
    query = query.or(`title.ilike.%${escaped}%,summary.ilike.%${escaped}%,content.ilike.%${escaped}%`);
  }

  query =
    sort === "views"
      ? query.order("view_count", { ascending: false })
      : query.order("created_at", { ascending: false });

  const { data, error } = await query.range(offset, offset + limit - 1);

  if (error) {
    console.error("[api/blog/posts]", error.message);
    return NextResponse.json(
      { error: "Could not load blog posts." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { posts: data ?? [] },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}
