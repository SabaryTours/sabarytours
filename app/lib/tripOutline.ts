export type TripOutlineCardMeta = {
  description?: string;
  image_url?: string;
  book_url?: string;
  tour_slug?: string;
  card_type?: "featured" | "upcoming";
  date?: string;
  time?: string;
  pickup?: string;
  inclusions?: string;
  price?: string;
  seats_remaining?: number | null;
  total_seats?: number | null;
  show_seats?: boolean;
  details?: string;
};

export function parseTripOutlineBody(raw: string | null | undefined): TripOutlineCardMeta {
  const fallback = (raw || "").trim();
  if (!fallback) return {};

  try {
    const parsed = JSON.parse(fallback) as TripOutlineCardMeta;
    if (parsed && typeof parsed === "object") {
      return {
        description: typeof parsed.description === "string" ? parsed.description : "",
        image_url: typeof parsed.image_url === "string" ? parsed.image_url : "",
        book_url: typeof parsed.book_url === "string" ? parsed.book_url : "",
        tour_slug: typeof parsed.tour_slug === "string" ? parsed.tour_slug : "",
        card_type: parsed.card_type === "featured" ? "featured" : "upcoming",
        date: typeof parsed.date === "string" ? parsed.date : "",
        time: typeof parsed.time === "string" ? parsed.time : "",
        pickup: typeof parsed.pickup === "string" ? parsed.pickup : "",
        inclusions: typeof parsed.inclusions === "string" ? parsed.inclusions : "",
        price: typeof parsed.price === "string" ? parsed.price : "",
        seats_remaining: typeof parsed.seats_remaining === "number" ? parsed.seats_remaining : null,
        total_seats: typeof parsed.total_seats === "number" ? parsed.total_seats : null,
        show_seats: parsed.show_seats === true,
        details: typeof parsed.details === "string" ? parsed.details : "",
      };
    }
  } catch {
    // Backward compatibility with legacy plain-text bodies.
  }

  return { description: fallback, image_url: "", book_url: "", card_type: "upcoming" };
}

export function buildTripOutlineBody(meta: TripOutlineCardMeta): string | null {
  const description = String(meta.description || "").trim();
  const image_url = String(meta.image_url || "").trim();
  const book_url = String(meta.book_url || "").trim();
  const tour_slug = String(meta.tour_slug || "").trim();
  const card_type = meta.card_type === "featured" ? "featured" : "upcoming";
  const date = String(meta.date || "").trim();
  const time = String(meta.time || "").trim();
  const pickup = String(meta.pickup || "").trim();
  const inclusions = String(meta.inclusions || "").trim();
  const price = String(meta.price || "").trim();
  const details = String(meta.details || "").trim();
  const seats_remaining = typeof meta.seats_remaining === "number" ? meta.seats_remaining : null;
  const total_seats = typeof meta.total_seats === "number" ? meta.total_seats : null;
  const show_seats = meta.show_seats === true;

  if (!description && !image_url && !book_url && !tour_slug && !date && !time && !pickup && !inclusions && !price && !details) return null;

  return JSON.stringify({
    description,
    image_url,
    book_url,
    tour_slug,
    card_type,
    date,
    time,
    pickup,
    inclusions,
    price,
    seats_remaining,
    total_seats,
    show_seats,
    details,
  });
}

const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Today's date in Ghana (UTC, no daylight saving) as YYYY-MM-DD. */
export function todayInGhana(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function parseIsoDate(date: string | undefined): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date || "").trim());
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** "2026-09-05" + "10:00" -> "Sat, 5 Sep 2026 · 10:00". Unknown formats are returned as typed. */
export function formatTourDate(date: string | undefined, time?: string): string {
  const raw = (date || "").trim();
  const parts = parseIsoDate(raw);
  if (!parts) return raw;
  const weekday = WEEKDAYS_SHORT[new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).getUTCDay()];
  const label = `${weekday}, ${parts.d} ${MONTH_NAMES_SHORT[parts.m - 1]} ${parts.y}`;
  const cleanTime = (time || "").trim();
  return cleanTime ? `${label} · ${cleanTime}` : label;
}

/**
 * A calendar card is over when its fixed date has passed, or (with no date)
 * when its whole month has passed. Over cards are hidden from the site: they
 * aren't upcoming, and their booking link would pre-fill a past date.
 */
export function isTripOutlineCardPast(
  meta: Pick<TripOutlineCardMeta, "date">,
  year: number,
  month: number,
  today: string = todayInGhana(),
): boolean {
  if (parseIsoDate(meta.date)) return (meta.date || "").trim() < today;
  const t = parseIsoDate(today)!;
  return year < t.y || (year === t.y && month < t.m);
}

/** True when a card's fixed date falls outside the month it is filed under. */
export function isTripOutlineDateInOtherMonth(
  meta: Pick<TripOutlineCardMeta, "date">,
  year: number,
  month: number,
): boolean {
  const parts = parseIsoDate(meta.date);
  return Boolean(parts && (parts.y !== year || parts.m !== month));
}
