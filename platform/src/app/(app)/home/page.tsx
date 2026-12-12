import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { STAFF_REDIRECTS } from "@/lib/menu-def";

// The old website Home page. One menu (owner 2026-12-11, plan docs/plans/navigation.md): staff open the Hub's Today
// (Company View with the Today boxes and My Work). Clients and subs keep their own start page: portal guests (0024) the
// Project Hub itself, the others the project list (they see items only inside each project, 0014).
export default async function Home() {
  const ctx = await getCtx();
  if (ctx.active) redirect(STAFF_REDIRECTS["/home"]);
  redirect(!ctx.companies.length && ctx.guestOf.length ? (ctx.guestOf.some((g) => g.portal_id) ? "/hub" : "/projects") : "/my-work");
}
