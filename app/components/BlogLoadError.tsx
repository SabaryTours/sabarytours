"use client";

interface BlogLoadErrorProps {
  onRetry: () => void;
  retrying?: boolean;
  compact?: boolean;
}

/** Shown when blog posts fail to load, so visitors don't see a false "No posts". */
export default function BlogLoadError({ onRetry, retrying = false, compact = false }: BlogLoadErrorProps) {
  return (
    <div
      role="alert"
      className={`rounded-2xl border border-dashed border-gray-200 bg-gray-50 text-center font-sans ${
        compact ? "px-4 py-6" : "px-6 py-12"
      }`}
    >
      <p className="text-gray-700 font-bold">We couldn&apos;t load the blog posts.</p>
      <p className="mt-2 text-sm text-gray-500">Please check your connection and try again.</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="mt-4 px-5 py-2.5 rounded-xl bg-[#ff5e00] text-white text-sm font-semibold hover:bg-[#e55500] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
      >
        {retrying ? "Trying again..." : "Try again"}
      </button>
    </div>
  );
}
