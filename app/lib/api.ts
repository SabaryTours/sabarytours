import { resolveBlogImageUrl } from './blogImages';
import { normalizeBlogTags } from './blogTags';
import { createClient } from '../utils/supabase/server';
import { createPublicClient } from '../utils/supabase/public';
import { Tour } from '../data/packages';
import { getTourBookingCounts } from './packagePopularity';
import { getLowestTierPrice, sortTourPriceTiers } from './tourPricing';
import { applyPackageCopyOverrides } from './packageCopy';
import {
  FEATURED_TOUR_MATCHERS,
  MAX_FEATURED_TOURS,
  matcherToFallbackCard,
  matchTourByPatterns,
  tourToFeaturedCard,
  type FeaturedTourCard,
  type TourForFeaturedCard,
} from './featuredTours';

type TourImageRow = {
  image_url: string;
  display_order: number;
};

type TourPriceRow = {
  amount: number;
  currency?: string | null;
  name?: string | null;
  package?: string | null;
};

type ItineraryRow = {
  type?: "time" | "day";
  day?: number;
  time?: string;
  title?: string;
  activity?: string;
  description?: string;
};

type TourRow = {
  id: string | number;
  title: string;
  tour_type?: string | null;
  slug?: string | null;
  category?: string | null;
  description?: string | null;
  duration?: string | null;
  location?: string | null;
  map_url?: string | null;
  currency?: string | null;
  tour_images?: TourImageRow[] | null;
  tour_prices?: TourPriceRow[] | null;
  itinerary?: ItineraryRow[] | null;
  whats_included?: string[] | null;
  exclusions?: string[] | null;
  what_to_bring?: string[] | null;
  group_size_options?: string[] | null;
  age_categories?: string[] | null;
  languages?: string[] | null;
  available_days?: string[] | null;
  blocked_dates?: string[] | null;
  time_slots?: string[] | null;
  total_seats?: number | null;
  seats_remaining?: number | null;
  show_booking_count?: boolean | null;
  show_seats?: boolean | null;
  view_count?: number | null;
  faq?: Array<{ question?: string; answer?: string }> | null;
};

type ReviewRow = {
  tour_slug?: string | null;
  rating: number;
};

// Helper to generate a slug if missing
const generateSlug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function mapTourFaq(raw: TourRow["faq"]) {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((item) => ({
      question: typeof item?.question === "string" ? item.question.trim() : "",
      answer: typeof item?.answer === "string" ? item.answer.trim() : "",
    }))
    .filter((item) => item.question && item.answer);
}

function mapTourMetaFields(t: TourRow) {
  const parseCount = (value: unknown) => {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };

  return {
    totalSeats: parseCount(t.total_seats),
    seatsRemaining: parseCount(t.seats_remaining),
    showBookingCount: Boolean(t.show_booking_count),
    showSeats: Boolean(t.show_seats),
    viewCount: parseCount(t.view_count) ?? 0,
  };
}

const FEATURED_TOUR_SELECT = `
  title,
  slug,
  category,
  duration,
  location,
  description,
  whats_included,
  tour_images(image_url, display_order)
`;

/** Same columns plus the group/private flag, which older databases may not have. */
const FEATURED_TOUR_SELECT_WITH_TYPE = `${FEATURED_TOUR_SELECT},
  tour_type
`;

/**
 * True when a query failed only because `tour_type` has not been migrated yet.
 * Callers retry without it and treat every tour as private, so the public
 * listings keep working if the code deploys before the migration runs.
 */
function isMissingTourTypeColumn(error: { message?: string } | null): boolean {
  const message = error?.message || "";
  return /tour_type/i.test(message) && /(schema cache|does not exist|column)/i.test(message);
}

/** Group departures are sold through the Upcoming tours calendar, not the catalog. */
function isPrivateTour(row: { tour_type?: string | null }): boolean {
  return (row.tour_type ?? "private") !== "group";
}

/** All published tours for the full catalog page (`/featured-tours`). */
export async function getAllPublishedTours(): Promise<FeaturedTourCard[]> {
  const supabase = createPublicClient();

  const publishedTours = (select: string) =>
    supabase
      .from("tours")
      .select(select)
      .eq("status", "published")
      .order("is_featured", { ascending: false })
      .order("updated_at", { ascending: false });

  let { data: tours, error } = await publishedTours(FEATURED_TOUR_SELECT_WITH_TYPE);
  if (error && isMissingTourTypeColumn(error)) {
    ({ data: tours, error } = await publishedTours(FEATURED_TOUR_SELECT));
  }

  if (error || !tours) {
    console.error("getAllPublishedTours:", error);
    return [];
  }

  return (tours as unknown as TourForFeaturedCard[])
    .filter(isPrivateTour)
    .map((tour) => tourToFeaturedCard(tour));
}

/** Featured tours marked in admin (`is_featured`), with legacy title-matcher fallback. */
export async function getFeaturedTours(
  limit = MAX_FEATURED_TOURS,
): Promise<FeaturedTourCard[]> {
  const supabase = createPublicClient();

  const featuredQuery = (select: string) =>
    supabase
      .from("tours")
      .select(select)
      .eq("status", "published")
      .eq("is_featured", true)
      .order("updated_at", { ascending: false });

  let { data: adminFeatured, error: featuredError } = await featuredQuery(
    FEATURED_TOUR_SELECT_WITH_TYPE,
  );
  if (featuredError && isMissingTourTypeColumn(featuredError)) {
    ({ data: adminFeatured, error: featuredError } = await featuredQuery(FEATURED_TOUR_SELECT));
  }

  const featuredPrivate = (adminFeatured as unknown as TourForFeaturedCard[] | null)?.filter(
    isPrivateTour,
  );
  if (!featuredError && featuredPrivate && featuredPrivate.length > 0) {
    return featuredPrivate.slice(0, limit).map((tour) => tourToFeaturedCard(tour));
  }

  if (featuredError && !/is_featured/i.test(featuredError.message)) {
    console.error("getFeaturedTours (admin featured):", featuredError);
  }

  const { data: tours, error } = await supabase
    .from("tours")
    .select(FEATURED_TOUR_SELECT)
    .eq("status", "published");

  if (error) {
    console.error("getFeaturedTours:", error);
    return FEATURED_TOUR_MATCHERS.slice(0, limit).map(matcherToFallbackCard);
  }

  const published = (tours || []) as TourForFeaturedCard[];

  return FEATURED_TOUR_MATCHERS.slice(0, limit).map((matcher) => {
    const tour = matchTourByPatterns(published, matcher.titlePatterns);
    if (!tour) return matcherToFallbackCard(matcher);

    return tourToFeaturedCard(tour, {
      title: matcher.displayTitle,
      duration: formatTourDurationFromMatcher(tour.duration, matcher.duration),
      location: tour.location?.trim() || matcher.location,
      highlights: matcher.highlights,
    });
  });
}

function formatTourDurationFromMatcher(
  tourDuration: string | null | undefined,
  matcherDuration: string
): string {
  const raw = tourDuration ? String(tourDuration).trim() : "";
  if (raw && /day|hour|min/i.test(raw)) return raw;
  if (raw && /^\d+(\.\d+)?$/.test(raw)) return matcherDuration;
  return raw || matcherDuration;
}

export async function getPackageBySlug(slug: string) {
  const supabase = createPublicClient();
  const { data: pkg, error } = await supabase
    .from('packages')
    .select('*')
    .eq('slug', slug)
    .single();

  if (error || !pkg) return null;
  return applyPackageCopyOverrides(pkg);
}

export async function getToursByCategory(categorySlug: string): Promise<Tour[]> {
  const supabase = createPublicClient();

  const { data: tours, error } = await supabase
    .from('tours')
    .select(`
      *,
      tour_images(image_url, display_order),
      tour_prices(amount, currency)
    `)
    .eq('category', categorySlug)
    .eq('status', 'published')
    .order('created_at', { ascending: false });

  if (error || !tours) {
    console.error("Supabase fetch error:", error);
    return [];
  }

  // Fetch review stats for all tours in this category
  const typedTours = (tours as TourRow[]).filter(isPrivateTour);
  const tourSlugs = typedTours.map((t) => t.slug || generateSlug(t.title)).filter(Boolean);
  const { data: reviewStats } = await supabase
    .from('reviews')
    .select('tour_slug, rating')
    .eq('status', 'approved')
    .in('tour_slug', tourSlugs);

  // Aggregate ratings per tour
  const ratingMap: Record<string, { total: number; count: number }> = {};
  ((reviewStats || []) as ReviewRow[]).forEach((r) => {
    if (!r.tour_slug) return;
    if (!ratingMap[r.tour_slug]) ratingMap[r.tour_slug] = { total: 0, count: 0 };
    ratingMap[r.tour_slug].total += r.rating;
    ratingMap[r.tour_slug].count += 1;
  });

  const tourIds = typedTours.map((t) => String(t.id));
  const bookingCounts = await getTourBookingCounts(supabase, tourIds);

  const mapped = typedTours.map((t) => {
    // Sort images by order
    const sortedImages = [...(t.tour_images || [])].sort((a, b) => a.display_order - b.display_order);
    const gallery = sortedImages.map((img) => img.image_url);
    const primaryImage = gallery[0] || '/assets/placeholder-tour.jpg'; // fallback

    const sortedTiers = sortTourPriceTiers(t.tour_prices || []);
    const { amount: basePrice, currency } = getLowestTierPrice(sortedTiers, t.currency);
    const slug = t.slug || generateSlug(t.title);
    const stats = ratingMap[slug];

    return {
      id: t.id.toString(), // Support UUID
      title: t.title,
      slug: slug,
      categorySlug: categorySlug, // keeping UI context
      image: primaryImage,
      gallery: gallery,
      description: t.description || '',
      price: `${currency} ${basePrice}`,
      priceValue: basePrice,
      priceCurrency: currency,
      duration: t.duration || 'Full Day',
      location: t.location || 'Ghana',
      map_url: t.map_url,
      price_tiers: sortedTiers,
      rating: stats ? Math.round((stats.total / stats.count) * 10) / 10 : undefined,
      reviewCount: stats?.count || 0,
      bookedCount: bookingCounts[String(t.id)] || 0,
      freeCancellation: true,
      ...mapTourMetaFields(t),
    } as Tour;
  });

  return mapped.sort((a, b) => (b.bookedCount || 0) - (a.bookedCount || 0));
}

export async function getSimilarTours(
  excludeSlug: string,
  categorySlug?: string | null,
): Promise<Tour[]> {
  if (categorySlug) {
    const tours = await getToursByCategory(categorySlug);
    return tours.filter((tour) => tour.slug !== excludeSlug).slice(0, 3);
  }

  const supabase = createPublicClient();
  const { data: tours, error } = await supabase
    .from("tours")
    .select(`
      *,
      tour_images(image_url, display_order),
      tour_prices(amount, currency)
    `)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(12);

  if (error || !tours) return [];

  const typedTours = (tours as TourRow[]).filter((tour) => {
    if (!isPrivateTour(tour)) return false;
    const slug = tour.slug || generateSlug(tour.title);
    return slug !== excludeSlug;
  });

  return typedTours.slice(0, 3).map((t) => {
    const sortedImages = [...(t.tour_images || [])].sort((a, b) => a.display_order - b.display_order);
    const gallery = sortedImages.map((img) => img.image_url);
    const primaryImage = gallery[0] || "/assets/placeholder-tour.jpg";
    const sortedTiers = sortTourPriceTiers(t.tour_prices || []);
    const { amount: basePrice, currency } = getLowestTierPrice(sortedTiers, t.currency);
    const slug = t.slug || generateSlug(t.title);

    return {
      id: t.id.toString(),
      title: t.title,
      slug,
      categorySlug: t.category || "",
      image: primaryImage,
      gallery,
      description: t.description || "",
      price: `${currency} ${basePrice}`,
      priceValue: basePrice,
      priceCurrency: currency,
      duration: t.duration || "Full Day",
      location: t.location || "Ghana",
      map_url: t.map_url,
      price_tiers: sortedTiers,
      freeCancellation: true,
      ...mapTourMetaFields(t),
    } as Tour;
  });
}

export async function getPublishedTourOptions(): Promise<
  Array<{
    slug: string;
    title: string;
    category: string | null;
    description: string;
    image_url: string;
    inclusions: string[];
    price: string;
    total_seats: number | null;
    seats_remaining: number | null;
    show_seats: boolean;
    tour_type: string;
  }>
> {
  const supabase = createPublicClient();
  const OPTION_SELECT = `
      title,
      slug,
      category,
      description,
      currency,
      whats_included,
      total_seats,
      seats_remaining,
      show_seats,
      tour_images(image_url, display_order),
      tour_prices(amount, currency, name)
  `;
  const optionsQuery = (select: string) =>
    supabase
      .from("tours")
      .select(select)
      .eq("status", "published")
      .order("title", { ascending: true });

  let { data, error } = await optionsQuery(`${OPTION_SELECT}, tour_type`);
  if (error && isMissingTourTypeColumn(error)) {
    ({ data, error } = await optionsQuery(OPTION_SELECT));
  }

  if (error || !data) return [];

  return (data as unknown as TourRow[]).map((tour) => {
    const images = [...(tour.tour_images || [])].sort((a, b) => a.display_order - b.display_order);
    const prices = sortTourPriceTiers(tour.tour_prices || []);
    const { amount, currency } = getLowestTierPrice(prices, tour.currency);

    return {
      slug: tour.slug || generateSlug(tour.title),
      title: tour.title,
      category: tour.category || null,
      description: tour.description || "",
      image_url: images[0]?.image_url || "",
      inclusions: Array.isArray(tour.whats_included) ? tour.whats_included : [],
      price: amount > 0 ? `${currency} ${amount}` : "",
      total_seats: tour.total_seats ?? null,
      seats_remaining: tour.seats_remaining ?? null,
      show_seats: tour.show_seats === true,
      tour_type: tour.tour_type || "private",
    };
  });
}

export async function getTourBySlug(tourSlug: string): Promise<Tour | null> {
  const supabase = createPublicClient();

  const { data: tours, error } = await supabase
    .from('tours')
    .select(`
      *,
      tour_images(image_url, display_order),
      tour_prices(*)
    `)
    .eq('status', 'published');

  if (error || !tours) return null;

  // Find by active generated slug
  const typedTours = tours as TourRow[];
  const matchedTour = typedTours.find((t) => (t.slug || generateSlug(t.title)) === tourSlug);

  if (!matchedTour) return null;
  const t = matchedTour;

  const sortedImages = [...(t.tour_images || [])].sort((a, b) => a.display_order - b.display_order);
  const gallery = sortedImages.map((img) => img.image_url);
  const primaryImage = gallery[0] || '/assets/placeholder-tour.jpg';

  const sortedTiers = sortTourPriceTiers(t.tour_prices || []);
  const { amount: basePrice, currency } = getLowestTierPrice(sortedTiers, t.currency);

  // Itinerary from JSONB column
  const rawItinerary = Array.isArray(t.itinerary) ? t.itinerary : [];
  const mappedItin = rawItinerary.map((i) => ({
    type: i.type === 'time' || (i.time && !i.day) ? 'time' : 'day',
    time: i.type === 'time' || (i.time && !i.day) ? i.time || '' : `Day ${i.day || ''}`,
    activity: i.title || i.activity || 'Activity',
    description: i.description || ''
  }));

  // What's Included from JSONB column
  const whatsIncluded = Array.isArray(t.whats_included) ? t.whats_included : [];
  const exclusions = Array.isArray(t.exclusions) ? t.exclusions : [];
  const whatToBring = Array.isArray(t.what_to_bring) ? t.what_to_bring : [];
  const groupSizeOptions = Array.isArray(t.group_size_options) ? t.group_size_options : [];
  const ageCategories = Array.isArray(t.age_categories) ? t.age_categories : [];
  const languages = Array.isArray(t.languages) ? t.languages : [];
  const faq = mapTourFaq(t.faq);

  // Fetch real review stats for this tour
  const resolvedSlug = t.slug || generateSlug(t.title);
  const { data: reviewData } = await supabase
    .from('reviews')
    .select('rating')
    .eq('status', 'approved')
    .eq('tour_slug', resolvedSlug);

  const reviewCount = reviewData?.length || 0;
  const avgRating = reviewCount > 0
    ? Math.round((((reviewData || []) as Pick<ReviewRow, "rating">[]).reduce((sum, r) => sum + r.rating, 0) / reviewCount) * 10) / 10
    : undefined;

  const bookingCounts = await getTourBookingCounts(supabase, [String(t.id)]);

  return {
    id: t.id.toString(),
    title: t.title,
    slug: resolvedSlug,
    categorySlug: t.category || "",
    image: primaryImage,
    gallery: gallery.length > 0 ? gallery : [primaryImage],
    availableDays: Array.isArray(t.available_days) ? t.available_days : [],
    blockedDates: Array.isArray(t.blocked_dates) ? t.blocked_dates : [],
    timeSlots: Array.isArray(t.time_slots) ? t.time_slots : [],
    description: t.description || '',
    price: `${currency} ${basePrice}`,
    priceValue: basePrice,
    priceCurrency: currency,
    duration: t.duration || 'Full Day',
    location: t.location || 'Ghana',
    map_url: t.map_url,
    price_tiers: sortedTiers,
    whatsIncluded: whatsIncluded,
    exclusions,
    whatToBring,
    groupSizeOptions,
    ageCategories,
    languages,
    faq,
    itinerary: mappedItin,
    rating: avgRating,
    reviewCount: reviewCount,
    bookedCount: bookingCounts[String(t.id)] || 0,
    freeCancellation: true,
    ...mapTourMetaFields(t),
  } as Tour;
}

// Blog Posts
export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  image: string;
  views: number;
  comments: number;
  author: string;
  date: string;
  publishedAtIso: string;
  modifiedAtIso?: string;
  content: string;
  excerpt?: string;
  tags?: string[];
  category?: string | null;
}

export async function getBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  const supabase = createPublicClient();

  const { data: post, error } = await supabase
    .from('posts')
    .select('*')
    .eq('status', 'published')
    .eq('slug', slug)
    .single();

  if (error || !post) return null;

  const resolvedSlug = post.slug || generateSlug(post.title);

  const publishedAtIso = post.created_at
    ? new Date(post.created_at).toISOString()
    : new Date().toISOString();
  const modifiedAtIso = post.updated_at
    ? new Date(post.updated_at).toISOString()
    : publishedAtIso;

  return {
    id: post.id.toString(),
    title: post.title,
    slug: resolvedSlug,
    image: resolveBlogImageUrl(post.image_url, resolvedSlug),
    views: post.view_count ?? 0,
    comments: post.comment_count ?? 0,
    author: 'Sabary Tours',
    date: new Date(post.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    publishedAtIso,
    modifiedAtIso,
    content: post.content || '',
    excerpt: post.summary || '',
    tags: normalizeBlogTags(Array.isArray(post.tags) ? post.tags.filter(Boolean) : []),
    category: typeof post.category === 'string' ? post.category : null,
  } as BlogPost;
}

export async function getRelatedBlogPosts(
  currentSlug: string,
  limit = 3,
): Promise<BlogPost[]> {
  const supabase = createPublicClient();

  const { data, error } = await supabase
    .from('posts')
    .select('*')
    .eq('status', 'published')
    .neq('slug', currentSlug)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) return [];

  return data.map((post) => {
    const resolvedSlug = post.slug || generateSlug(post.title);
    const publishedAtIso = post.created_at
      ? new Date(post.created_at).toISOString()
      : new Date().toISOString();
    const modifiedAtIso = post.updated_at
      ? new Date(post.updated_at).toISOString()
      : publishedAtIso;
    return {
      id: post.id.toString(),
      title: post.title,
      slug: resolvedSlug,
      image: resolveBlogImageUrl(post.image_url, resolvedSlug),
      views: post.view_count ?? 0,
      comments: post.comment_count ?? 0,
      author: 'Sabary Tours',
      date: new Date(post.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      publishedAtIso,
      modifiedAtIso,
      content: post.content || '',
      excerpt: post.summary || '',
      tags: normalizeBlogTags(Array.isArray(post.tags) ? post.tags.filter(Boolean) : []),
      category: typeof post.category === 'string' ? post.category : null,
    } as BlogPost;
  });
}

// Hero Images
export interface HeroImage {
  id: string;
  image_url: string;
  display_order: number;
  is_active: boolean;
  created_at?: string;
}

export async function getHeroImages(activeOnly: boolean = false): Promise<HeroImage[]> {
  const supabase = createPublicClient();
  let query = supabase
    .from('hero_images')
    .select('*')
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;

  if (error || !data) {
    console.error("Error fetching hero images:", error);
    return [];
  }

  return data as HeroImage[];
}

export async function addHeroImage(imageUrl: string, displayOrder: number = 0): Promise<HeroImage | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('hero_images')
    .insert([{ image_url: imageUrl, display_order: displayOrder, is_active: true }])
    .select()
    .single();

  if (error) {
    console.error("Error adding hero image:", error);
    return null;
  }
  return data as HeroImage;
}

export async function updateHeroImage(id: string, updates: Partial<HeroImage>): Promise<HeroImage | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('hero_images')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error("Error updating hero image:", error);
    return null;
  }
  return data as HeroImage;
}

export async function deleteHeroImage(id: string): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase
    .from('hero_images')
    .delete()
    .eq('id', id);

  if (error) {
    console.error("Error deleting hero image:", error);
    return false;
  }
  return true;
}

// What's Happening Now
export interface NowHappening {
  id: string;
  name: string;
  status: string;
  image_url: string;
  link_url?: string | null;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  /** Last day to show it (YYYY-MM-DD); null = until switched off. */
  ends_on?: string | null;
}

/**
 * Entries still worth showing: active, ongoing/upcoming, not past their
 * "show until" day, and one card per name (two "Cape Coast Tour" cards, one
 * ongoing and one upcoming, read as a mistake; the ongoing one wins).
 */
export function liveHappeningsForDisplay(events: NowHappening[], today: string): NowHappening[] {
  const live = events.filter(
    (event) =>
      event.is_active &&
      (event.status === "ongoing" || event.status === "upcoming") &&
      !(event.ends_on && event.ends_on < today),
  );
  // Pick one entry per name, preferring "ongoing"; keep the admin's order.
  const winner = new Map<string, NowHappening>();
  for (const event of live) {
    const key = event.name.trim().toLowerCase();
    const current = winner.get(key);
    if (!current || (current.status !== "ongoing" && event.status === "ongoing")) winner.set(key, event);
  }
  return live.filter((event) => winner.get(event.name.trim().toLowerCase()) === event);
}

export function filterLiveHappenings(events: NowHappening[]): NowHappening[] {
  return events.filter(
    (event) =>
      event.is_active &&
      (event.status === "ongoing" || event.status === "upcoming")
  );
}

export async function getHappenings(): Promise<NowHappening[]> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("now_happenings")
    .select("*")
    .eq("is_active", true)
    .in("status", ["ongoing", "upcoming"])
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error || !data) {
    console.error("Error fetching happenings:", error);
    return [];
  }

  return liveHappeningsForDisplay(data as NowHappening[], new Date().toISOString().slice(0, 10));
}

export interface TripOutlineMonth {
  id?: string;
  year: number;
  month: number;
  title: string;
  body: string | null;
  description?: string | null;
  image_url?: string | null;
  book_url?: string | null;
  card_type?: "featured" | "upcoming";
  accent_color: string;
  is_published?: boolean;
  sort_order?: number;
}

export async function getTripOutlineForYear(year: number): Promise<TripOutlineMonth[]> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("trip_year_outline")
    .select("id, year, month, title, body, description, image_url, book_url, card_type, accent_color, is_published, sort_order")
    .eq("year", year)
    .eq("is_published", true)
    .order("month", { ascending: true })
    .order("sort_order", { ascending: true });

  if (error) {
    console.error("trip_year_outline fetch:", error);
    return [];
  }
  return (data as TripOutlineMonth[]) || [];
}
