import { type SupabaseClient, createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** True when the two NEXT_PUBLIC_SUPABASE_* values are in .env.local. */
export const supabaseConfigured = Boolean(url && key);

// The phone app (/field, same address) syncs with the same project: it reads the URL and the
// publishable key from here, and the login the website keeps in this browser.
if (typeof window !== "undefined" && url && key) {
  try {
    window.localStorage.setItem("ftth-sync-config", JSON.stringify({ url, key }));
  } catch {
    /* private mode: the offline copy carries the same values */
  }
}

let client: SupabaseClient | null = null;

/** One shared client for the whole site (created on first use, in the browser). */
export function supabase(): SupabaseClient {
  if (!url || !key) throw new Error("Supabase is not configured: add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local");
  client ??= createClient(url, key);
  return client;
}

/** SHA-256 of the drawing file: the same DXF gets the same id for the whole team. */
export async function fileFingerprint(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
