"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import TourLoader from "./TourLoader";
import BlogPostCard, { type BlogCardPost } from "./BlogPostCard";
import BlogFeaturedArticle from "./BlogFeaturedArticle";
import BlogSearchBar from "./BlogSearchBar";
import BlogLoadError from "./BlogLoadError";
import { BLOG_CATEGORIES } from "../lib/blogCategories";
import { formatBlogHashtag } from "../lib/blogTags";
import { mapBlogCardRow } from "../lib/blogPosts";
import { fetchBlogPosts } from "../lib/blogClient";

const PAGE_SIZE = 6;
// Every published post (card fields only) feeds the category sections, so
// older categories and their "See more" counts don't drop off the page.
const ALL_POSTS_LIMIT = 200;

export default function BlogBrowse() {
  const searchParams = useSearchParams();
  const queryFromUrl = searchParams.get("q")?.trim() || "";
  const tagFromUrl = searchParams.get("tag")?.replace(/^#+/, "").trim() || "";
  const isSearching = Boolean(queryFromUrl) || Boolean(tagFromUrl);

  const [sectionPosts, setSectionPosts] = useState<BlogCardPost[]>([]);
  const [posts, setPosts] = useState<BlogCardPost[]>([]);
  const [featuredPost, setFeaturedPost] = useState<BlogCardPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  // Bumped by "Try again" to re-run every load below.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchBlogPosts({ featured: true, limit: 1 })
      .then((rows) => {
        if (!cancelled) setFeaturedPost(rows[0] ? mapBlogCardRow(rows[0]) : null);
      })
      .catch(() => {
        // The featured banner is optional; the list below reports errors.
        if (!cancelled) setFeaturedPost(null);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (isSearching) {
      setSectionPosts([]);
      return;
    }
    let cancelled = false;
    fetchBlogPosts({ limit: ALL_POSTS_LIMIT })
      .then((rows) => {
        if (!cancelled) setSectionPosts(rows.map(mapBlogCardRow));
      })
      .catch(() => {
        // Sections are extra; the "All posts" list below shows any error.
        if (!cancelled) setSectionPosts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isSearching, reloadKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    setLoadMoreError(false);
    setPage(0);

    fetchBlogPosts({ q: queryFromUrl, tag: tagFromUrl, limit: PAGE_SIZE })
      .then((rows) => {
        if (cancelled) return;
        setPosts(rows.map(mapBlogCardRow));
        setHasMore(rows.length === PAGE_SIZE);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to fetch blog posts:", error);
        setPosts([]);
        setHasMore(false);
        setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [queryFromUrl, tagFromUrl, reloadKey]);

  const sectionGroups = useMemo(() => {
    if (isSearching) return [];

    return BLOG_CATEGORIES.map((category) => {
      const all = sectionPosts.filter((post) => post.category === category.slug);
      return {
        ...category,
        posts: all.slice(0, 3),
        totalCount: all.length,
      };
    }).filter((section) => section.posts.length > 0);
  }, [isSearching, sectionPosts]);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const rows = await fetchBlogPosts({
        q: queryFromUrl,
        tag: tagFromUrl,
        offset: nextPage * PAGE_SIZE,
        limit: PAGE_SIZE,
      });
      setPosts((prev) => [...prev, ...rows.map(mapBlogCardRow)]);
      setHasMore(rows.length === PAGE_SIZE);
      setPage(nextPage);
    } catch (error) {
      console.error("Failed to load more blog posts:", error);
      setLoadMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const loadMoreButton = (label: string) =>
    hasMore ? (
      <div className="flex flex-col items-center gap-2">
        {loadMoreError ? (
          <p className="text-sm text-red-600 font-sans">Couldn&apos;t load more posts. Please try again.</p>
        ) : null}
        <button
          type="button"
          onClick={handleLoadMore}
          disabled={loadingMore}
          className="px-6 py-3 rounded-xl bg-[#ff5e00] text-white font-sans font-semibold hover:bg-[#e55500] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
        >
          {loadingMore ? "Loading..." : loadMoreError ? "Try again" : label}
        </button>
      </div>
    ) : null;

  return (
    <div className="space-y-8">
      {!isSearching && featuredPost ? <BlogFeaturedArticle post={featuredPost} /> : null}

      <BlogSearchBar defaultQuery={queryFromUrl} />

      {loading ? (
        <div className="flex justify-center items-center py-12">
          <TourLoader />
        </div>
      ) : loadError ? (
        <BlogLoadError onRetry={() => setReloadKey((key) => key + 1)} />
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 px-6 py-12 text-center font-sans">
          {isSearching ? (
            <>
              <p className="text-gray-700 font-bold">
                {tagFromUrl ? `No posts are tagged ${formatBlogHashtag(tagFromUrl)} yet.` : "No posts matched your search."}
              </p>
              <p className="mt-2 text-sm text-gray-500">Try another keyword or browse all posts below.</p>
            </>
          ) : (
            <>
              <p className="text-gray-700 font-bold">No posts available yet.</p>
              <p className="mt-2 text-sm text-gray-500">Check back soon for new stories and travel tips.</p>
            </>
          )}
        </div>
      ) : isSearching ? (
        <>
          <p className="text-sm text-gray-600 font-sans">
            {tagFromUrl ? (
              <>
                Posts tagged <span className="font-bold text-[#222]">{formatBlogHashtag(tagFromUrl)}</span>
                {queryFromUrl ? <> matching &ldquo;{queryFromUrl}&rdquo;</> : null}
                {" · "}
                <Link href="/blog" className="font-bold text-[#ff5e00] hover:text-[#e55500]">Show all posts</Link>
              </>
            ) : (
              <>
                Showing results for <span className="font-bold text-[#222]">&ldquo;{queryFromUrl}&rdquo;</span>
              </>
            )}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {posts.map((post) => (
              <BlogPostCard key={post.id} post={post} compact />
            ))}
          </div>
          {loadMoreButton("Load more results")}
        </>
      ) : (
        <div className="space-y-12">
          {sectionGroups.length > 0
            ? sectionGroups.map((section) => (
                <section key={section.slug} className="space-y-5">
                  <div>
                    <h3
                      className="text-xl sm:text-2xl font-bold text-[#222] uppercase"
                      style={{ fontFamily: "var(--font-unlimited-pie)" }}
                    >
                      {section.label}
                    </h3>
                    <p className="text-sm text-gray-600 font-sans">{section.description}</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {section.posts.map((post) => (
                      <BlogPostCard key={post.id} post={post} compact />
                    ))}
                  </div>
                  {section.totalCount > 3 ? (
                    <div className="flex justify-end mt-2">
                      <a
                        href={`/blog/category/${section.slug}`}
                        className="inline-flex items-center gap-1 text-sm font-bold text-[#ff5e00] hover:text-[#e55500] transition-colors"
                      >
                        See more {section.label} →
                      </a>
                    </div>
                  ) : null}
                </section>
              ))
            : null}

          <section className="space-y-5">
            <div>
              <h3
                className="text-xl sm:text-2xl font-bold text-[#222] uppercase"
                style={{ fontFamily: "var(--font-unlimited-pie)" }}
              >
                All posts
              </h3>
              <p className="text-sm text-gray-600 font-sans">Browse every published article</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {posts.map((post) => (
                <BlogPostCard key={post.id} post={post} compact />
              ))}
            </div>
            {loadMoreButton("Load older blogs")}
          </section>
        </div>
      )}
    </div>
  );
}
