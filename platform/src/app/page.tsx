import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";

// The front door (site root, sign-in without a ?next=, the home-screen app). Owner 2026-12-09: staff land straight in
// the Project Hub's overview. One menu (owner 2026-12-11): the old Home page is gone for staff (/home opens the Hub's
// Today). Clients and subs keep their own start page (/home sends them on).
export default async function Index() {
  const ctx = await getCtx();
  redirect(ctx.active ? "/hub?go=today" : "/home");   // owner 2026-12-15: always the overview in All Projects
}
