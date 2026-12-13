export type TourMap = {
  /** URL that can be shown in an iframe, when we can build one. */
  embedUrl: string | null;
  /** Link that opens the location in Google Maps. */
  openUrl: string;
};

/**
 * Admins paste all kinds of Google Maps links. Only /maps/embed URLs may be
 * shown inside our page (Google blocks framing of normal links, which left an
 * empty box), so convert what we can into an embed and always keep a plain
 * "Open in Google Maps" link.
 */
export function resolveTourMap(raw: string | null | undefined): TourMap | null {
  const url = raw?.trim();
  if (!url) return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, "");
  const isGoogleMaps = host === "google.com" && parsed.pathname.startsWith("/maps");

  if (isGoogleMaps && parsed.pathname.startsWith("/maps/embed")) {
    return { embedUrl: url, openUrl: url };
  }

  if (isGoogleMaps) {
    // .../maps/place/<Name>/@lat,lng,zoom/...  or  ...?q=<query>
    const coords = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(parsed.pathname);
    const place = /\/maps\/place\/([^/]+)/.exec(parsed.pathname)?.[1];
    const query =
      parsed.searchParams.get("q") ||
      (place ? decodeURIComponent(place.replace(/\+/g, " ")) : null) ||
      (coords ? `${coords[1]},${coords[2]}` : null);
    if (query) {
      return {
        embedUrl: `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`,
        openUrl: url,
      };
    }
  }

  // Short links (maps.app.goo.gl) and anything else: link out only.
  return { embedUrl: null, openUrl: url };
}
