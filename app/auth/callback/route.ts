import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const client = await supabase();
  const code = new URL(request.url).searchParams.get("code");
  if (client && code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) return new NextResponse(null, { status: 303, headers: { Location: "/papers", "Cache-Control": "no-store" } });
  }
  return new NextResponse(null, { status: 303, headers: { Location: "/?login=failed", "Cache-Control": "no-store" } });
}
