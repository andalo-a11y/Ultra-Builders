import type { SupabaseClient } from "@supabase/supabase-js";
import type { Ctx } from "@/lib/context";
import type { Lang } from "@/lib/i18n";
import { BUILT_SLOTS } from "@/lib/menu-def";
import { assistantOn, menuPerson } from "@/lib/menu";
import { hubMenu } from "@/hub/nav";
import { logoUrl } from "@/lib/branding";
import { withSiteMenu, type SiteMenuOpts } from "@/hub/sitemenu";

// The one menu for a staff member on a page that isn't the Hub (src/hub/sitemenu.ts), read as the signed-in person:
// the money switch (field crew), whether the database lets them read the cost book, their clock and unread messages.
// Same reads as the Hub (src/app/hub/route.ts); a part that can't be read is left out (no clock, no number).
// Guests (no active company): null — they keep their own website menu.
export async function siteMenuFor(sb: SupabaseClient, ctx: Ctx, lang: Lang, path: string): Promise<SiteMenuOpts | null> {
  if (!ctx.active) return null;
  const cid = ctx.active.id, field = ctx.active.role === "field";
  const [moneyRes, bookRes, clockRes, unreadRes] = await Promise.all([
    field ? sb.rpc("my_money", { p_company: cid }) : Promise.resolve(null),
    field ? sb.from("cost_items").select("id").eq("company_id", cid).limit(1) : Promise.resolve(null),
    sb.from("time_entries").select("project_name, clock_in").eq("company_id", cid).eq("user_id", ctx.userId).is("clock_out", null).order("clock_in").limit(1),
    sb.rpc("msg_unread", { p_company: cid }),
  ]);
  const money = moneyRes === null || moneyRes.data === true;
  let unread = 0;
  if (!unreadRes.error && unreadRes.data && typeof unreadRes.data === "object") for (const v of Object.values(unreadRes.data as Record<string, unknown>)) unread += Number(v) || 0;
  const mine = (clockRes.data ?? [])[0] as { project_name: string; clock_in: string } | undefined;
  const clock = clockRes.error ? null : { on: !!mine, project: mine?.project_name ?? "", since: mine?.clock_in ?? "" };
  const p = { ...menuPerson(ctx, money), slots: BUILT_SLOTS };
  return {
    menu: hubMenu(p, lang, { clock: !!clock, unread, menu: ctx.prefs.menu }),
    lang, path, company: ctx.active.name, logo: logoUrl(ctx.active.branding), crew: field, clock, assist: assistantOn(ctx.active.role),
    money, book: !!bookRes?.data?.length,
  };
}

/** A stand-alone Hub page (/hub/subs, /hub/bills, /hub/estimate, /hub/costbook) with the one menu instead of the
 *  "back to Hub" pill, for staff. Guests and signed-out people get the page as it was. */
export async function withStaffMenu(html: string, o: { sb: SupabaseClient; ctx: Ctx; lang: Lang; path: string; nonce: string }) {
  const m = await siteMenuFor(o.sb, o.ctx, o.lang, o.path);
  return m ? withSiteMenu(html, m, o.nonce) : html;
}
