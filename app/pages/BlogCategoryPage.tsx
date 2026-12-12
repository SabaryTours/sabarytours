"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft01Icon } from "hugeicons-react";
import BlogPostCard, { type BlogCardPost } from "../components/BlogPostCard";
import TourLoader from "../components/TourLoader";
import Footer from "../components/Footer";
import BlogLoadError from "../components/BlogLoadError";
import { mapBlogCardRow } from "../lib/blogPosts";
import { fetchBlogPosts } from "../lib/blogClient";

const PAGE_SIZE = 9;

interface BlogCategoryPageProps {
  slug: string;
  label: string;
  description: string;
}

export default function BlogCategoryPage({ slug, label, description }: BlogCategoryPageProps) {
  const [posts, setPosts] = useState<BlogCardPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  // Bumped by "Try again" to reload.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    setLoadMoreError(false);
    setPage(0);

    fetchBlogPosts({ category: slug, limit: PAGE_SIZE })
      .then((rows) => {
        if (cancelled) return;
        setPosts(rows.map(mapBlogCardRow));
        setHasMore(rows.length === PAGE_SIZE);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to fetch category posts:", error);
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
  }, [slug, reloadKey]);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const rows = await fetchBlogPosts({ category: slug, offset: nextPage * PAGE_SIZE, limit: PAGE_SIZE });
      setPosts((prev) => [...prev, ...rows.map(mapBlogCardRow)]);
      setHasMore(rows.length === PAGE_SIZE);
      setPage(nextPage);
    } catch (error) {
      console.error("Failed to load more category posts:", error);
      setLoadMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 min-h-screen">
        {/* Back link */}
        <Link
          href="/blog"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#ff5e00] hover:underline mb-6 transition-colors"
        >
          <ArrowLeft01Icon size={16} />
          Back to all blogs
        </Link>

        {/* Category header */}
        <div className="mb-8">
          <h1
            className="text-2xl sm:text-3xl font-bold text-[#222] uppercase"
            style={{ fontFamily: "var(--font-unlimited-pie)" }}
          >
            {label}
          </h1>
          <p className="text-sm text-gray-600 font-sans mt-1">{description}</p>
        </div>

        {/* Posts grid */}
        {loading ? (
          <div className="flex justify-center items-center py-12">
            <TourLoader />
          </div>
        ) : loadError ? (
          <BlogLoadError onRetry={() => setReloadKey((key) => key + 1)} />
        ) : posts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 px-6 py-12 text-center font-sans">
            <p className="text-gray-700 font-bold">No posts in this category yet.</p>
            <p className="mt-2 text-sm text-gray-500">Check back soon for new stories and travel tips.</p>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {posts.map((post) => (
                <BlogPostCard key={post.id} post={post} compact />
              ))}
            </div>
            {hasMore ? (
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
                  {loadingMore ? "Loading..." : loadMoreError ? "Try again" : "Load more posts"}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
