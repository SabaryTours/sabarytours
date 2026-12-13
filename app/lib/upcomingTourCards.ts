import type { TripOutlineMonth } from "./api";
import type { UpcomingTourCardData } from "../components/UpcomingTourCard";
import { formatTourDate, isTripOutlineCardPast, parseTripOutlineBody, todayInGhana } from "./tripOutline";
import { resolveTripOutlineBookUrl } from "./tourUrls";

/** Shared by the homepage calendar and /upcoming-tours so both show the same cards. */
export function buildUpcomingTourCard(row: TripOutlineMonth, fallbackTitle: string, index: number): UpcomingTourCardData {
  const meta = parseTripOutlineBody(row.body || "");
  return {
    key: row.id || `${row.month}-${index}`,
    title: row.title?.trim() || fallbackTitle,
    description: row.description || meta.description || "",
    image_url: row.image_url || meta.image_url || "",
    book_url: resolveTripOutlineBookUrl({
      title: row.title,
      tour_slug: meta.tour_slug,
      book_url: row.book_url || meta.book_url,
      date: meta.date,
      time: meta.time,
      pickup: meta.pickup,
      schedule_id: row.id,
    }),
    card_type: row.card_type || meta.card_type || "upcoming",
    date: formatTourDate(meta.date, meta.time),
    inclusions: meta.inclusions || "",
    price: meta.price || "",
    seats_remaining: meta.seats_remaining ?? null,
    total_seats: meta.total_seats ?? null,
    show_seats: meta.show_seats === true,
    details: meta.details || "",
    accent_color: row.accent_color || "#ff5e00",
  };
}

/** Calendar rows that are still ahead of us (see isTripOutlineCardPast). */
export function upcomingTripOutlineRows(rows: TripOutlineMonth[], today: string = todayInGhana()): TripOutlineMonth[] {
  return rows.filter((row) => !isTripOutlineCardPast(parseTripOutlineBody(row.body || ""), row.year, row.month, today));
}
