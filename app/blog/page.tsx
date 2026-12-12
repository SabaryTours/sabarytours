import { Metadata } from "next";
import BlogPage from "../pages/BlogPage";

// Cached and rebuilt at most every 5 minutes (ISR) instead of rendering for
// every visitor. Admin saves refresh it immediately (lib/revalidateSite).
export const revalidate = 300;

export const metadata: Metadata = {
  title: "Travel Blog & Ghana Guides | Sabary Tours",
  description: "Read the latest travel tips, destination guides, and stories about experiencing Ghana from the Sabary Tours blog.",
};

export default function Blog() {
  return <BlogPage />;
}

