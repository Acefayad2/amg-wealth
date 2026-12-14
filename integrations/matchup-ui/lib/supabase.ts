import { createClient } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";
import { isAmgAppHost } from "./app-embed";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://jkwhoisuhcbkokwntrfg.supabase.co";
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imprd2hvaXN1aGNia29rd250cmZnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU1Njc0NzMsImV4cCI6MjA4MDkyNzQ3M30.TbylFatKse3YAvRIEAJzuh2GczfxYEB4N2iAhy8XISY";

const appOrigin = typeof window !== "undefined" && isAmgAppHost(window.location.hostname);

// The app and its same-origin frame use the same normal Supabase cookie session.
// The public website keeps its existing local session and login behavior.
export const supabase = appOrigin ? createBrowserClient(supabaseUrl, supabasePublishableKey) : createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Provider consent completes in the system browser, separately from the app cookie session.
// A transient client retains the public portal's existing implicit callback format without
// copying a PKCE verifier across browser storage partitions or persisting another session.
export function calendarAuthorizationClient() {
  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: "implicit" },
  });
}
