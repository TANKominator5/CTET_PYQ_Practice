import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseConfig } from "./config";

export const supabase = cache(async () => {
  const config = supabaseConfig();
  if (!config) return null;
  const jar = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(items) {
        try {
          items.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          // The proxy refreshes cookies for Server Components.
        }
      },
    },
  });
});

export const currentLearner = cache(async () => {
  const client = await supabase();
  if (!client) return null;
  const { data } = await client.auth.getClaims();
  return data?.claims.app_metadata?.provider === "google" && data.claims.sub
    ? { client, id: data.claims.sub, email: data.claims.email }
    : null;
});

export async function requireLearner() {
  const learner = await currentLearner();
  if (!learner) redirect("/?login=required");
  return learner;
}
