import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

let publicClient: SupabaseClient | null = null;

/**
 * Anonymous Supabase client for public, read-only page data.
 *
 * Unlike utils/supabase/server, it never reads request cookies, so pages that
 * use it can be statically cached (ISR) instead of re-rendering for every
 * visitor. It sees exactly what a logged-out visitor sees (RLS as `anon`).
 * Don't use it for anything that depends on the signed-in user.
 */
export function createPublicClient(): SupabaseClient {
  if (!publicClient) {
    publicClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  return publicClient;
}
