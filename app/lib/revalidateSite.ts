import { revalidatePath } from "next/cache";

/**
 * Public pages are cached (ISR). Call this after content changes so visitors
 * see the update right away instead of after the cache window.
 */
export function revalidatePublicSite(): void {
  try {
    revalidatePath("/", "layout");
  } catch (error) {
    console.error("revalidatePublicSite failed:", error);
  }
}

/** Wraps a route handler: a successful (2xx) response refreshes the cached public site. */
export function withSiteRevalidation<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    const response = await handler(...args);
    if (response.ok) revalidatePublicSite();
    return response;
  };
}
