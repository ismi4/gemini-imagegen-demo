import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Lazily-created service-role client. Lazy so that when STORE=local we never
 * touch these env vars (and never throw for missing them). The service_role
 * key bypasses RLS — this only ever runs server-side in API routes.
 */
let client: SupabaseClient | null = null;

export const BUCKET = "photogen";

export function supabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    throw new Error("STORE=supabase requires SUPABASE_URL and SUPABASE_SERVICE_KEY");
  }
  client = createClient(url, key, {
    auth: { persistSession: false },
    // Next.js patches global fetch and caches responses by default. supabase-js
    // uses fetch internally, so without this every query would serve a stale
    // cached row. Force no-store so reads always hit the live DB.
    global: { fetch: (input: any, init?: any) => fetch(input, { ...init, cache: "no-store" }) },
  });
  return client;
}
