"use server";

import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

export async function signIn() {
  const client = await supabase();
  if (!client || !process.env.SITE_URL) redirect("/?login=setup");
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: new URL("/auth/callback", process.env.SITE_URL).href },
  });
  if (error || !data.url) redirect("/?login=failed");
  redirect(data.url);
}

export async function signOut() {
  const client = await supabase();
  if (client) await client.auth.signOut({ scope: "local" });
  redirect("/");
}
