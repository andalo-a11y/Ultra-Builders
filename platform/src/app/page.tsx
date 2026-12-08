import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";

// The front door (site root, sign-in without a ?next=, the home-screen app). Owner 2026-12-09: staff land straight in
// the Project Hub's overview; the old Home page stays at /home (website menu, "Back to website" in the Hub, and
// "Old Home page" in the Hub's Today boxes). Clients and subs keep their own start page (/home sends them on).
export default async function Index() {
  const ctx = await getCtx();
  redirect(ctx.active ? "/hub" : "/home");
}
