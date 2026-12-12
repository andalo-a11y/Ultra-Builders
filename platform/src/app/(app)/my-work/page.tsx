import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { isClosed, isOverdue, today } from "@/lib/format";
import type { Item } from "@/lib/types";
import ItemRow from "@/components/ItemRow";
import { getT } from "@/lib/i18n/server";
import { STAFF_REDIRECTS } from "@/lib/menu-def";
export async function generateMetadata() { return { title: (await getT())("work.meta") }; }

// "My Work": the first screen. Only what needs this person's attention, nothing else.
export default async function MyWork() {
  const ctx = await getCtx();
  // clients and subs see items only inside each project (0014), so their start page is the project list
  if (!ctx.companies.length && ctx.guestOf.length) redirect(ctx.guestOf.some((g) => g.portal_id) ? "/hub" : "/projects");
  // staff: My Work is a section of the Hub's Today now (one menu, owner 2026-12-11; same items and rules, src/lib/my-work.ts)
  if (ctx.active) redirect(STAFF_REDIRECTS["/my-work"]);
  const sb = await supabaseServer();
  const t = await getT();
  const show = { overdue: true, mine: true, waiting: true, recent: true, ...ctx.prefs.home };

  const q = sb.from("items").select("*").order("updated_at", { ascending: false }).limit(500);
  const [{ data: items }, { data: projects }] = await Promise.all([
    q,
    sb.from("projects").select("id, name, company_id").neq("status", "closed"),
  ]);
  const all = (items ?? []) as Item[];
  const pname = new Map((projects ?? []).map((p) => [p.id, p.name as string]));
  const open = all.filter((i) => !isClosed(i));
  const mine = open.filter((i) => i.assignee_ids.includes(ctx.userId));
  const overdue = open.filter((i) => isOverdue(i) && i.assignee_ids.includes(ctx.userId));
  const waiting = open.filter((i) => i.ball_in_court === ctx.userId && !i.assignee_ids.includes(ctx.userId));
  const dueSoon = mine.filter((i) => i.due_date && i.due_date >= today()).slice(0, 5);
  const recent = all.slice(0, 8);
  const hour = new Date().getHours();
  const hello = t(hour < 12 ? "hello.morning" : hour < 17 ? "hello.afternoon" : "hello.evening");

  // each section is one dark box (.sbox), heading and count included: no white text straight on the wallpaper
  // (owner 2026-12-09; scripts/rehearsal/boxes.cjs checks /my-work)
  const Section = ({ title, list, emptyText, tone, children }: { title: string; list: Item[]; emptyText: string; tone?: string; children?: ReactNode }) => (
    <section className="sbox" style={{ marginTop: 16 }}>
      <div className="section-title"><h2>{title}</h2><span className="chip" style={tone ? { color: tone } : undefined}>{list.length}</span></div>
      <div className="card list-card">
        {list.length ? list.slice(0, 25).map((i) => <ItemRow key={i.id} item={i} projectName={pname.get(i.project_id)} lang={t.lang} />)
          : <div className="empty" style={{ padding: 20 }}>{emptyText}</div>}
      </div>
      {children}
    </section>
  );

  const nothingYet = !all.length;
  return (
    <>
      <div className="top"><h1 style={{ fontSize: 18 }}>{t("work.title")}</h1><div className="spacer" />
        <Link className="btn sm" href="/settings/me">{t("work.customize")}</Link>
      </div>
      <div className="page">
        <div className="page-head"><div><h1>{hello}, {ctx.name.split(" ")[0]}</h1>
          <p className="muted">{t.n("work.openItems", open.length)} {t.n("work.acrossProjects", pname.size)}</p></div></div>

        {nothingYet ? (
          <div className="card empty">
            <h3>{t("work.emptyH")}</h3>
            <p>{t("work.emptyP")}</p>
            <p style={{ marginTop: 14 }}><Link className="btn primary" href="/projects">{t("work.seeProjects")}</Link></p>
          </div>
        ) : (
          <>
            {show.overdue && overdue.length > 0 && <Section title={t("work.overdue")} list={overdue} tone="var(--bad)" emptyText="" />}
            {show.mine && <Section title={t("work.mine")} list={mine} emptyText={t("work.mineEmpty")}>
              {dueSoon.length > 0 && <p className="faint" style={{ marginTop: 8 }}>{t("work.nextDue")} {dueSoon.map((i) => i.title).join(", ")}</p>}
            </Section>}
            {show.waiting && waiting.length > 0 && <Section title={t("work.waiting")} list={waiting} emptyText="" />}
            {show.recent && <Section title={t("work.recent")} list={recent} emptyText={t("work.recentEmpty")} />}
          </>
        )}
      </div>
    </>
  );
}
