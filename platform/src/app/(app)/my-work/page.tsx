import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { isClosed, isOverdue, today } from "@/lib/format";
import type { Item } from "@/lib/types";
import ItemRow from "@/components/ItemRow";
export const metadata = { title: "My Work" };

// "My Work": the first screen. Only what needs this person's attention, nothing else.
export default async function MyWork() {
  const ctx = await getCtx();
  // clients and subs see items only inside each project (0014), so their start page is the project list
  if (!ctx.companies.length && ctx.guestOf.length) redirect("/projects");
  const sb = await supabaseServer();
  const show = { overdue: true, mine: true, waiting: true, recent: true, ...ctx.prefs.home };

  let q = sb.from("items").select("*").order("updated_at", { ascending: false }).limit(500);
  if (ctx.active) q = q.eq("company_id", ctx.active.id);
  const [{ data: items }, { data: projects }] = await Promise.all([
    q,
    sb.from("projects").select("id, name, company_id").neq("status", "closed"),
  ]);
  const all = (items ?? []) as Item[];
  const pname = new Map((projects ?? []).map((p) => [p.id, p.name as string]));
  const open = all.filter((i) => !isClosed(i));
  const mine = open.filter((i) => i.assignee_ids.includes(ctx.userId));
  const overdue = open.filter((i) => isOverdue(i) && (i.assignee_ids.includes(ctx.userId) || ctx.active?.role !== "field"));
  const waiting = open.filter((i) => i.ball_in_court === ctx.userId && !i.assignee_ids.includes(ctx.userId));
  const dueSoon = mine.filter((i) => i.due_date && i.due_date >= today()).slice(0, 5);
  const recent = all.slice(0, 8);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const Section = ({ title, list, emptyText, tone }: { title: string; list: Item[]; emptyText: string; tone?: string }) => (
    <>
      <div className="section-title"><h2>{title}</h2><span className="chip" style={tone ? { color: tone } : undefined}>{list.length}</span></div>
      <div className="card list-card">
        {list.length ? list.slice(0, 25).map((i) => <ItemRow key={i.id} item={i} projectName={pname.get(i.project_id)} />)
          : <div className="empty" style={{ padding: 20 }}>{emptyText}</div>}
      </div>
    </>
  );

  const nothingYet = !all.length;
  return (
    <>
      <div className="top"><h1 style={{ fontSize: 18 }}>My Work</h1><div className="spacer" />
        <Link className="btn sm" href="/settings/me">Customize</Link>
      </div>
      <div className="page">
        <div className="page-head"><div><h1>{hello}, {ctx.name.split(" ")[0]}</h1>
          <p className="muted">{open.length} open item{open.length === 1 ? "" : "s"} across {pname.size} project{pname.size === 1 ? "" : "s"}.</p></div></div>

        {nothingYet ? (
          <div className="card empty">
            <h3>Nothing here yet</h3>
            <p>This page shows only what needs you: items assigned to you, anything overdue, and what’s waiting on your answer.</p>
            <p style={{ marginTop: 14 }}><Link className="btn primary" href="/projects">{ctx.active && ctx.active.role !== "field" ? "Create your first project" : "See your projects"}</Link></p>
          </div>
        ) : (
          <>
            {show.overdue && overdue.length > 0 && <Section title="Overdue" list={overdue} tone="var(--bad)" emptyText="" />}
            {show.mine && <Section title="Assigned to me" list={mine} emptyText="Nothing assigned to you. Nice." />}
            {show.mine && dueSoon.length > 0 && <p className="faint" style={{ marginTop: 8 }}>Next due: {dueSoon.map((i) => i.title).join(", ")}</p>}
            {show.waiting && waiting.length > 0 && <Section title="Waiting on my answer" list={waiting} emptyText="" />}
            {show.recent && <Section title="Recently changed" list={recent} emptyText="No recent changes." />}
          </>
        )}
      </div>
    </>
  );
}
