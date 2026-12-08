"use client";
// /assistant: past chats (left), the chat full size (main), and "What the assistant changed" (the person's own
// suggestions by day and project, with what happened to each, a link to the record and Undo). Reads only through
// the person's own login; RLS limits every row to their own (0011 chats, 0028 suggestions).
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useLang, useT } from "@/components/I18n";
import { AssistantPanel, SPARK } from "@/components/Assistant";
import { PROPOSAL_COLS, hubSpot, openHub, type Proposal } from "@/components/AssistantCard";
import type { Key } from "@/lib/i18n";

type Chat = { id: string; title: string; updated_at: string };
const DAY = (s: string) => new Date(s).toLocaleDateString("en-CA", { timeZone: "America/Denver" });   // YYYY-MM-DD

export default function AssistantPage({ companyId, projects, tab: tab0, chat: chat0 }: {
  companyId: string; projects: Record<string, string>; tab: "chat" | "changes"; chat: string | null;
}) {
  const t = useT();
  const lang = useLang();
  const [sb] = useState(supabaseBrowser);
  const [tab, setTab] = useState(tab0);
  const [chats, setChats] = useState<Chat[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [openChat, setOpenChat] = useState<{ id: string | null; n: number }>({ id: chat0, n: chat0 ? 1 : 0 });
  const [rows, setRows] = useState<Proposal[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const loadChats = useCallback(async () => {
    const { data } = await sb.from("assistant_chats").select("id, title, updated_at").eq("company_id", companyId)
      .order("updated_at", { ascending: false }).limit(100);
    setChats((data ?? []) as Chat[]);
  }, [sb, companyId]);
  const loadRows = useCallback(async () => {
    const { data } = await sb.from("assistant_proposals").select(PROPOSAL_COLS).eq("company_id", companyId)
      .order("created_at", { ascending: false }).limit(300);
    setRows((data ?? []) as Proposal[]);
  }, [sb, companyId]);
  useEffect(() => { loadChats(); }, [loadChats]);
  useEffect(() => { if (tab === "changes") loadRows(); }, [tab, loadRows]);
  useEffect(() => {   // keep the address in step, so a refresh or the back button lands on the same view
    const u = new URL(location.href);
    if (tab === "changes") u.searchParams.set("tab", "changes"); else u.searchParams.delete("tab");
    if (current && tab === "chat") u.searchParams.set("chat", current); else u.searchParams.delete("chat");
    history.replaceState(null, "", u.pathname + u.search);
  }, [tab, current]);

  const onChat = useCallback((id: string | null) => {
    setCurrent(id);
    if (id) loadChats();
  }, [loadChats]);
  const open = (id: string | null) => { setTab("chat"); setOpenChat((o) => ({ id, n: o.n + 1 })); };
  async function del(id: string) {
    await sb.rpc("assistant_chat_delete", { p_chat: id });
    setChats((c) => c.filter((x) => x.id !== id));
    if (current === id) open(null);
  }
  async function undo(id: string) {
    setErr(""); setBusy(id);
    const { error } = await sb.rpc("assistant_undo", { p_id: id });
    setBusy(null);
    if (error) setErr(/changed by someone/i.test(error.message) ? t("ai.card.undoChanged") : /permission/i.test(error.message) ? t("ai.card.noPerm") : t("ai.card.failed"));
    await loadRows();
  }

  const fmtDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(lang === "es" ? "es-US" : "en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const fmtTime = (s: string) => new Date(s).toLocaleTimeString(lang === "es" ? "es-US" : "en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" });
  const fmtShort = (s: string) => new Date(s).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { timeZone: "America/Denver", month: "short", day: "numeric" });
  // by day (when it was decided, or suggested if still waiting), then by project
  const groups: [string, [string, Proposal[]][]][] = [];
  for (const r of rows ?? []) {
    const day = DAY(r.decided_at ?? r.created_at);
    const s = hubSpot(r.path);
    const proj = s ? projects[s.project] ?? s.project : t("aip.company");
    let g = groups.find(([d]) => d === day); if (!g) { g = [day, []]; groups.push(g); }
    let p = g[1].find(([n]) => n === proj); if (!p) { p = [proj, []]; g[1].push(p); }
    p[1].push(r);
  }

  return (
    <div className="aip">
      <div className="aip-head sbox">
        <h1>{t("aip.title")}</h1>
        <div className="seg" role="group" aria-label={t("aip.title")}>
          <button type="button" aria-pressed={tab === "chat"} onClick={() => setTab("chat")}>{t("aip.tabChat")}</button>
          <button type="button" aria-pressed={tab === "changes"} onClick={() => setTab("changes")}>{t("aip.tabChanges")}</button>
        </div>
      </div>
      <div className="aip-grid" hidden={tab !== "chat"}>
        <nav className="aip-side" aria-label={t("ai.past")}>
          <button type="button" className="aip-new" onClick={() => open(null)}>{SPARK}<span>{t("ai.new")}</span></button>
          <div className="ai-sec">{t("ai.past")}</div>
          {!chats.length && <p className="ai-fine">{t("aip.noChats")}</p>}
          <div className="ai-chats">
            {chats.map((c) => (
              <div key={c.id} className="ai-chat-row" aria-current={c.id === current || undefined}>
                <button type="button" className="ai-link" onClick={() => open(c.id)} title={c.title}>
                  <span>{c.title || "…"}</span><small>{fmtShort(c.updated_at)}</small>
                </button>
                <button type="button" className="ai-x" onClick={() => del(c.id)} aria-label={t("ai.del")} title={t("ai.del")}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>))}
          </div>
          <p className="ai-fine">{t("ai.private")}</p>
        </nav>
        <div className="aip-main"><AssistantPanel page companyId={companyId} openChat={openChat} onChat={onChat} focusKey={openChat.n} /></div>
      </div>
      {tab === "changes" && (
        <section className="aip-changes sbox" aria-label={t("aip.tabChanges")}>
          <p className="muted">{t("aip.changesIntro")}</p>
          {err && <div className="notice bad" role="alert">{err}</div>}
          {rows === null ? <p className="muted">{t("ai.card.loading")}</p> : !rows.length ? <p className="empty">{t("aip.noChanges")}</p> : groups.map(([day, projs]) => (
            <div key={day} className="aip-day">
              <h2 className="section-title">{fmtDay(day)}</h2>
              {projs.map(([proj, list]) => (
                <div key={proj} className="card aip-proj">
                  <h3>{proj}</h3>
                  <ul>
                    {list.map((r) => (
                      <li key={r.id} data-proposal={r.id}>
                        <span className={`chip aip-st ${r.status}`}>{t(("aip.st." + r.status) as Key)}</span>
                        <span className="aip-sum">{r.summary}{r.edited && <em className="muted"> · {t("aip.edited")}</em>}</span>
                        <span className="muted aip-time">{fmtTime(r.decided_at ?? r.created_at)}</span>
                        <span className="aip-acts">
                          {r.status === "pending" && r.chat_id && <button type="button" className="btn sm" onClick={() => open(r.chat_id)}>{t("aip.review")}</button>}
                          {r.status === "applied" && <button type="button" className="btn sm" disabled={busy === r.id} onClick={() => undo(r.id)}>{t("ai.card.undo")}</button>}
                          {hubSpot(r.path) && r.status !== "rejected" && <button type="button" className="btn sm" onClick={() => openHub(r.path)}>{t("ai.card.open")}</button>}
                          {r.chat_id && r.status !== "pending" && <button type="button" className="btn sm ghost" onClick={() => open(r.chat_id)}>{t("aip.chat")}</button>}
                        </span>
                      </li>))}
                  </ul>
                </div>))}
            </div>))}
        </section>)}
    </div>
  );
}
