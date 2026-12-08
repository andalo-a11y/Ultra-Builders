"use client";
// A suggested change, shown as a card in the assistant chat (0028; owner 2026-12-09: "approve it right there").
// The person whose chat made it approves, edits-then-approves, rejects, or later undoes it HERE, with their own rights
// (public.assistant_decide / assistant_undo; RLS shows each person only their own suggestions). Nothing in the Hub
// changes until they press Approve.
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useT } from "@/components/I18n";
import type { Key } from "@/lib/i18n";

export type Proposal = {
  id: string; chat_id: string | null; path: string; op: "set" | "merge" | "delete"; data: Record<string, unknown> | null;
  summary: string; reason: string; source: string; money: boolean; status: string; note: string;
  created_at: string; decided_at: string | null; edited: boolean; undone_at: string | null;
};
export const PROPOSAL_COLS = "id, chat_id, path, op, data, summary, reason, source, money, status, note, created_at, decided_at, edited, undone_at";

// Hub collection → Hub tab (src/hub/nav.ts)
const TAB: Record<string, string> = { invoices: "invoices", estimates: "estimates", draws: "draws", changeOrders: "changes",
  documents: "documents", punch: "punch", events: "calendar", phases: "schedule", photos: "photos", closeout: "closeout", rfis: "rfis" };
/** projects/<id>/<collection>/<doc> → the project id and Hub tab ("overview" for the project itself). */
export function hubSpot(path: string): { project: string; tab: string; collection: string } | null {
  const p = path.split("/");
  if (p[0] !== "projects" || !p[1]) return null;
  return { project: p[1], collection: p[2] ?? "", tab: TAB[p[2] ?? ""] ?? "overview" };
}
/** Opens the Hub on that project and tab (from the website, or from inside the Hub's assistant frame). */
export function openHub(path: string) {
  const s = hubSpot(path); if (!s) return;
  try { localStorage.setItem("ubp-project", s.project); } catch { /* private mode: the Hub opens its default project */ }
  const top = window.top ?? window;
  if (top.location.pathname === "/hub") { top.location.hash = s.tab; top.location.reload(); }
  else top.location.href = "/hub#" + s.tab;
}

const HIDDEN = new Set(["createdBy", "createdAt", "updatedAt", "id"]);
const label = (k: string) => { const s = k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); };
const editable = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);
function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.map((x) => (x && typeof x === "object" ? String((x as { name?: unknown }).name ?? "…") : String(x))).join(", ") || "—";
  if (typeof v === "object") return JSON.stringify(v).slice(0, 200);
  return String(v).slice(0, 400);
}

export function ProposalCard({ id, initial, onChange }: { id: string; initial?: Proposal; onChange?: (p: Proposal) => void }) {
  const t = useT();
  const [p, setP] = useState<Proposal | null>(initial ?? null);
  const [editing, setEditing] = useState(false);
  const [vals, setVals] = useState<Record<string, string | boolean>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sb] = useState(supabaseBrowser);

  const reload = async () => {
    const { data } = await sb.from("assistant_proposals").select(PROPOSAL_COLS).eq("id", id).maybeSingle();
    if (data) { setP(data as Proposal); onChange?.(data as Proposal); }
    return data as Proposal | null;
  };
  useEffect(() => { if (!initial) reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id]);
  useEffect(() => { if (initial) setP(initial); }, [initial]);

  if (!p) return <div className="ai-card" aria-busy="true"><span className="ai-card-st">{t("ai.card.loading")}</span></div>;
  const fields = p.op === "delete" || !p.data ? [] : Object.entries(p.data).filter(([k]) => !HIDDEN.has(k));

  const failMsg = (m: string) => /permission/i.test(m) ? t("ai.card.noPerm") : /changed by someone/i.test(m) ? t("ai.card.undoChanged")
    : /Not allowed/i.test(m) ? t("ai.card.notYours") : t("ai.card.failed");
  async function decide(approve: boolean, withEdits = false) {
    setErr("");
    let data: Record<string, unknown> | null = null;
    if (withEdits && p?.data) {
      data = { ...p.data };
      for (const [k, v] of Object.entries(vals)) {
        const was = p.data[k];
        if (typeof was === "number") {
          const n = Number(String(v).replace(/[$,\s]/g, ""));
          if (String(v).trim() === "" || !Number.isFinite(n)) { setErr(t("ai.card.badNumber", { field: label(k) })); return; }
          data[k] = n;
        } else data[k] = v;
      }
    }
    setBusy(true);
    const { error } = await sb.rpc("assistant_decide", { p_id: id, p_approve: approve, p_note: "", ...(data ? { p_data: data } : {}) });
    setBusy(false);
    if (error) { setErr(failMsg(error.message)); return; }
    setEditing(false); await reload();
  }
  async function undo() {
    setErr(""); setBusy(true);
    const { error } = await sb.rpc("assistant_undo", { p_id: id });
    setBusy(false);
    if (error) { setErr(failMsg(error.message)); return; }
    await reload();
  }
  const startEdit = () => {
    setVals(Object.fromEntries(fields.filter(([, v]) => editable(v)).map(([k, v]) => [k, typeof v === "boolean" ? v : v === null ? "" : String(v)])));
    setEditing(true); setErr("");
  };

  const stKey = ("ai.card.st." + (p.status === "applied" && p.edited ? "edited" : p.status)) as Key;
  return (
    <div className="ai-card" data-status={p.status} data-proposal={p.id}>
      <div className="ai-card-st">{t(stKey)}</div>
      <strong className="ai-card-h">{p.summary}</strong>
      {p.reason && <p className="ai-card-r">{p.reason}</p>}
      {p.op === "delete" && <p className="ai-card-r">{t("ai.card.delete")}</p>}
      {!!fields.length && (
        <dl className="ai-card-f">
          {fields.map(([k, v]) => (
            <div key={k}>
              <dt>{label(k)}</dt>
              <dd>{editing && k in vals
                ? typeof vals[k] === "boolean"
                  ? <input type="checkbox" checked={vals[k] as boolean} aria-label={label(k)} onChange={(e) => setVals({ ...vals, [k]: e.target.checked })} />
                  : <input className="ai-card-in" value={vals[k] as string} aria-label={label(k)} maxLength={4000}
                      inputMode={typeof v === "number" ? "decimal" : undefined} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
                : show(v)}</dd>
            </div>))}
        </dl>)}
      {p.status === "stale" && <p className="ai-card-r">{t("ai.card.staleHint")}</p>}
      {err && <p className="ai-card-err" role="alert">{err}</p>}
      <div className="ai-card-b">
        {p.status === "pending" && !editing && <>
          <button type="button" className="ai-card-btn pri" disabled={busy} onClick={() => decide(true)}>{t("ai.card.approve")}</button>
          {p.op !== "delete" && fields.some(([, v]) => editable(v)) &&
            <button type="button" className="ai-card-btn" disabled={busy} onClick={startEdit}>{t("ai.card.edit")}</button>}
          <button type="button" className="ai-card-btn" disabled={busy} onClick={() => decide(false)}>{t("ai.card.reject")}</button>
        </>}
        {p.status === "pending" && editing && <>
          <button type="button" className="ai-card-btn pri" disabled={busy} onClick={() => decide(true, true)}>{t("ai.card.saveApprove")}</button>
          <button type="button" className="ai-card-btn" disabled={busy} onClick={() => { setEditing(false); setErr(""); }}>{t("ai.card.cancel")}</button>
        </>}
        {p.status === "applied" && <button type="button" className="ai-card-btn" disabled={busy} onClick={undo}>{t("ai.card.undo")}</button>}
        {hubSpot(p.path) && p.status !== "rejected" &&
          <button type="button" className="ai-card-btn link" onClick={() => openHub(p.path)}>{t("ai.card.open")}</button>}
      </div>
    </div>
  );
}
