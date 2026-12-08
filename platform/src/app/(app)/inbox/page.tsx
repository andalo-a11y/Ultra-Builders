import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { assistantOn } from "@/lib/menu";
import { supabaseServer } from "@/lib/supabase/server";
import Decide from "./Decide";
import { getT } from "@/lib/i18n/server";
import { hasKey, type Key } from "@/lib/i18n";
export async function generateMetadata() { return { title: (await getT())("off.in.meta") }; }

type Row = { id: string; path: string; op: string; data: Record<string, unknown> | null; summary: string; reason: string; source: string;
  money: boolean; status: string; created_at: string; decided_at: string | null; note: string; created_by: string | null };

// The assistant's suggestions. Nothing changes in the Hub until the owner/admin approves one here
// (assistant_decide writes it through the normal Hub write, with history and a version check).
export default async function Inbox() {
  const ctx = await getCtx();
  if (!ctx.active || !isAdmin(ctx.active.role) || !assistantOn(ctx.active.role)) redirect("/home");
  const sb = await supabaseServer();
  const t = await getT();
  const [{ data: pending }, { data: done }] = await Promise.all([
    sb.from("assistant_proposals").select("*").eq("company_id", ctx.active.id).eq("status", "pending").order("created_at").limit(200),
    sb.from("assistant_proposals").select("*").eq("company_id", ctx.active.id).neq("status", "pending").order("decided_at", { ascending: false }).limit(30),
  ]);
  const rows = [...(pending ?? []), ...(done ?? [])] as Row[];
  const ids = [...new Set(rows.map((r) => r.created_by).filter(Boolean))] as string[];
  const { data: who } = ids.length ? await sb.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const names = Object.fromEntries((who ?? []).map((p) => [p.id as string, (p.full_name as string) || t("off.in.someone")]));
  const fmt = (s: string) => new Date(s).toLocaleString(t.lang === "es" ? "es-US" : "en-US", { timeZone: "America/Denver", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const card = (r: Row, live: boolean) => (
    <div key={r.id} className="card" style={{ padding: 14, marginBottom: 10 }}>
      <div className="row" style={{ gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong>{r.summary}</strong>
        {r.money && <span className="chip">{t("off.in.money")}</span>}
        {!live && <span className="chip">{hasKey("off.in.st." + r.status) ? t(("off.in.st." + r.status) as Key) : r.status}</span>}
        <span className="spacer" />
        <span className="muted">{names[r.created_by ?? ""] ?? t("off.in.someone")} · {fmt(r.created_at)}</span>
      </div>
      {r.reason && <p style={{ margin: "6px 0" }}>{r.reason}</p>}
      {r.source && <p className="muted" style={{ margin: "4px 0" }}>{t("off.in.source")} {r.source}</p>}
      <details><summary className="muted">{t("off.in.exact")} ({r.op} {r.path})</summary>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{JSON.stringify(r.data, null, 2)}</pre></details>
      {live ? <Decide id={r.id} /> : r.note ? <p className="muted">{t("off.in.note")} {r.note}</p> : null}
    </div>
  );
  return (
    <div className="h-panel" style={{ maxWidth: 860 }}>
      <div className="row" style={{ alignItems: "baseline" }}><h1>{t("off.in.title")}</h1><span className="spacer" /><a className="btn sm" href="/settings/assistant">{t("off.in.settings")}</a></div>
      <p className="muted">{t("off.in.intro")}</p>
      <h2 className="section-title">{t("off.in.waiting", { n: pending?.length ?? 0 })}</h2>
      {(pending ?? []).length ? (pending as Row[]).map((r) => card(r, true)) : <p className="empty">{t("off.in.none")}</p>}
      {!!done?.length && <><h2 className="section-title">{t("off.in.decided")}</h2>{(done as Row[]).map((r) => card(r, false))}</>}
    </div>
  );
}
