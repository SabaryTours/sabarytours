import { notFound } from "next/navigation";
import { Metadata } from "next";
import { getToursByCategory, getPackageBySlug } from "../../lib/api";
import { createPublicClient } from "../../utils/supabase/public";
import CategoryPage from "../../pages/CategoryPage";

// Cached and rebuilt at most every 5 minutes (ISR) instead of rendering for
// every visitor. Admin saves refresh it immediately (lib/revalidateSite).
export const revalidate = 300;

// Build each page on its first visit, then serve it from the cache.
export function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{
    categorySlug: string;
  }> | {
    categorySlug: string;
  };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const resolvedParams = params instanceof Promise ? await params : params;
  const { categorySlug } = resolvedParams;
  
  const category = await getPackageBySlug(categorySlug);
  
  if (!category) return { title: "Package Not Found - Sabary Tours" };
  
  return {
    title: `${category.title} Packages | Sabary Tours`,
    description: category.description?.substring(0, 160) || `Explore carefully curated ${category.title} packages with Sabary Tours.`,
    openGraph: {
      title: `${category.title} Packages - Sabary Tours`,
      description: category.description?.substring(0, 160) || `Explore carefully curated ${category.title} packages with Sabary Tours.`,
      images: category.image_url ? [category.image_url] : [],
    },
  };
}

export default async function CategoryRoute({ params }: PageProps) {
  // Handle both sync and async params
  const resolvedParams = params instanceof Promise ? await params : params;
  const { categorySlug } = resolvedParams;
  
  const category = await getPackageBySlug(categorySlug);
  const tours = await getToursByCategory(categorySlug);

  if (!category) {
    notFound();
  }

  return <CategoryPage category={category} tours={tours} />;
}

