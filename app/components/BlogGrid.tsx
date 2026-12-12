"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import TourLoader from "./TourLoader";
import BlogPostCard, { type BlogCardPost } from "./BlogPostCard";
import BlogLoadError from "./BlogLoadError";
import { mapBlogCardRow } from "../lib/blogPosts";
import { fetchBlogPosts } from "../lib/blogClient";

const PAGE_SIZE = 6;

interface BlogGridProps {
  limit?: number;
  loadMoreHref?: string;
}

type BlogGridPost = BlogCardPost;

export default function BlogGrid({ limit, loadMoreHref }: BlogGridProps) {
  const [posts, setPosts] = useState<BlogGridPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  // Bumped by "Try again" to reload.
  const [reloadKey, setReloadKey] = useState(0);

  const pageSize = limit ?? PAGE_SIZE;
  const isPreview = Boolean(limit && loadMoreHref);

  // Throws on failure (after one automatic retry) so callers can show an error
  // instead of a false "No blogs available".
  const fetchPosts = async (pageNumber: number, append: boolean) => {
    const rows = await fetchBlogPosts({ offset: pageNumber * pageSize, limit: pageSize });
    const mapped: BlogGridPost[] = rows.map(mapBlogCardRow);
    setHasMore(!isPreview && mapped.length === pageSize);
    setPosts((prev) => (append ? [...prev, ...mapped] : mapped));
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    fetchPosts(0, false)
      .catch((error) => {
        console.error("Failed to fetch blog posts:", error);
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit, loadMoreHref, reloadKey]);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      await fetchPosts(nextPage, true);
      setPage(nextPage);
    } catch (error) {
      console.error("Failed to load more blog posts:", error);
      setLoadMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-12">
        <TourLoader />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="py-6 max-w-xl mx-auto">
        <BlogLoadError onRetry={() => setReloadKey((key) => key + 1)} />
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="flex justify-center items-center py-12">
        <div className="text-gray-600">No blogs available</div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap justify-center" style={{ gap: "20px" }}>
        {posts.map((post) => (
          <BlogPostCard key={post.id} post={post} />
        ))}
      </div>

      {loadMoreHref ? (
        <div className="flex justify-center">
          <Link
            href={loadMoreHref}
            className="px-6 py-3 rounded-xl bg-[#ff5e00] text-white font-sans font-semibold hover:bg-[#e55500] transition-colors"
          >
            View all blogs
          </Link>
        </div>
      ) : (
        hasMore && (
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
              {loadingMore ? "Loading..." : loadMoreError ? "Try again" : "Load older blogs"}
            </button>
          </div>
        )
      )}
    </div>
  );
}
