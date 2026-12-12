/**
 * Client-side: ask the server to refresh the cached public pages after an
 * admin screen writes to Supabase directly (not through an /api/admin route).
 * Best-effort; the cache also expires on its own.
 */
export function refreshPublicSite(): void {
  fetch("/api/admin/revalidate", { method: "POST" }).catch(() => {});
}
