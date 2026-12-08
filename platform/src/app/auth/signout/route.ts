import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const sb = await supabaseServer();
  await sb.rpc("push_unsubscribe", { p_endpoint: null });   // sign-out stops this person's clock-out reminders on every device
  await sb.auth.signOut();
  // The browser forgets what it kept for this person: photo/file answers and the Hub's code (HTTP cache). The Hub's
  // copy of records (IndexedDB) is removed by the sign-in page this goes to (src/app/login/LoginForm.tsx).
  const res = NextResponse.redirect(new URL("/login", request.url), { status: 303 });
  res.headers.set("Clear-Site-Data", '"cache"');
  return res;
}
