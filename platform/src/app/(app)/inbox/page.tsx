import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { assistantOn } from "@/lib/menu";
import { supabaseServer } from "@/lib/supabase/server";
import Decide from "./Decide";
export const metadata = { title: "Suggestions" };

type Row = { id: string; path: string; op: string; data: Record<string, unknown> | null; summary: string; reason: string; source: string;
  money: boolean; status: string; created_at: string; decided_at: string | null; note: string; created_by: string | null };

// The assistant's suggestions. Nothing changes in the Hub until the owner/admin approves one here
// (assistant_decide writes it through the normal Hub write, with history and a version check).
export default async function Inbox() {
  const ctx = await getCtx();
  if (!ctx.active || !isAdmin(ctx.active.role) || !assistantOn(ctx.active.role)) redirect("/home");
  const sb = await supabaseServer();
  const [{ data: pending }, { data: done }] = await Promise.all([
    sb.from("assistant_proposals").select("*").eq("company_id", ctx.active.id).eq("status", "pending").order("created_at").limit(200),
    sb.from("assistant_proposals").select("*").eq("company_id", ctx.active.id).neq("status", "pending").order("decided_at", { ascending: false }).limit(30),
  ]);
  const rows = [...(pending ?? []), ...(done ?? [])] as Row[];
  const ids = [...new Set(rows.map((r) => r.created_by).filter(Boolean))] as string[];
  const { data: who } = ids.length ? await sb.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const names = Object.fromEntries((who ?? []).map((p) => [p.id as string, (p.full_name as string) || "a team member"]));
  const fmt = (s: string) => new Date(s).toLocaleString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const card = (r: Row, live: boolean) => (
    <div key={r.id} className="card" style={{ padding: 14, marginBottom: 10 }}>
      <div className="row" style={{ gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong>{r.summary}</strong>
        {r.money && <span className="chip">money</span>}
        {!live && <span className="chip">{r.status}</span>}
        <span className="spacer" />
        <span className="muted">{names[r.created_by ?? ""] ?? "a team member"} · {fmt(r.created_at)}</span>
      </div>
      {r.reason && <p style={{ margin: "6px 0" }}>{r.reason}</p>}
      {r.source && <p className="muted" style={{ margin: "4px 0" }}>Source: {r.source}</p>}
      <details><summary className="muted">Exact change ({r.op} {r.path})</summary>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{JSON.stringify(r.data, null, 2)}</pre></details>
      {live ? <Decide id={r.id} /> : r.note ? <p className="muted">Note: {r.note}</p> : null}
    </div>
  );
  return (
    <div className="h-panel" style={{ maxWidth: 860 }}>
      <div className="row" style={{ alignItems: "baseline" }}><h1>Assistant suggestions</h1><span className="spacer" /><a className="btn sm" href="/settings/assistant">Settings</a></div>
      <p className="muted">The assistant never changes the Hub itself. Approve to apply a change (it is recorded in the Hub history as
        “your name (approved assistant suggestion)”). If the record changed since the suggestion, it is marked stale instead.</p>
      <h2 className="section-title">Waiting ({pending?.length ?? 0})</h2>
      {(pending ?? []).length ? (pending as Row[]).map((r) => card(r, true)) : <p className="empty">Nothing waiting.</p>}
      {!!done?.length && <><h2 className="section-title">Recently decided</h2>{(done as Row[]).map((r) => card(r, false))}</>}
    </div>
  );
}
