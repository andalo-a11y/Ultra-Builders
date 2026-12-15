"use client";
// The assistant chat (plan-assistant-phase1 §2a). Owner 2026-12-07: it lives in the TOP BAR on every screen.
//  - Computers: "✦ Ask" next to search opens a side panel on the right. Wide screens: the page narrows to make room
//    (nothing is covered); narrower computers: the panel slides over the page. ⌘J / Ctrl+J toggles, Esc closes.
//  - Phones: a ✦ button in the top bar opens a bottom sheet; drag it down, tap the handle or the dimmed page to close.
//  - The Project Hub isn't React: it shows this same panel in a frame from /assistant/embed (src/hub/assistant.ts).
// Answers stream from the `assistant` Edge Function, called with the person's own login, so it sees only what they may.
// It never changes anything itself: changes come back as cards in the chat (components/AssistantCard.tsx) that the
// person approves, edits, rejects or undoes right there (0028). The /assistant page shows the same chat full size.
// Speed (owner OK 2026-12-14): each tool the assistant uses arrives as a live step ("Reading invoices on 306 N Willow…"),
// listed above the answer while it works and folded away after; "Think harder" asks for the model's high effort for
// the next question only (default is medium).
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useLang, useT } from "@/components/I18n";
import { hasKey } from "@/lib/i18n";
import { PROPOSAL_COLS, ProposalCard, type Proposal } from "@/components/AssistantCard";
import Markdown from "@/components/Markdown";

/** One live step from the function (index.ts "step" / "step_done"): checked words only, turned into a sentence here. */
type Step = { id: number; tool: string; project?: string; collection?: string; query?: string; done?: boolean; ok?: boolean };
type Msg = { role: "user" | "assistant"; text: string; proposals?: { id: string; row?: Proposal }[]; error?: boolean; steps?: Step[] };
type Row = { role: "user" | "assistant"; text: string; created_at: string };
type Chat = { id: string; title: string; updated_at: string };
/** Where the person is (the Hub's current project and tab). Only `project` and `tab` are sent to the function. */
export type AiContext = { project: string; name: string; tab?: string; tabLabel?: string };

export const SPARK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
    <path d="M11 3.5c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z" />
    <path d="M18.5 15.5c.25 1.5.95 2.2 2.5 2.5-1.55.3-2.25 1-2.5 2.5-.25-1.5-.95-2.2-2.5-2.5 1.55-.3 2.25-1 2.5-2.5z" />
  </svg>
);
const X = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>;
const UP = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>;
const FULL = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" /></svg>;
const COPY = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="8.5" y="8.5" width="11" height="11" rx="2.5" /><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" /></svg>;
const CHECK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const CHEV = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>;
const STOP = <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="7" y="7" width="10" height="10" rx="2" /></svg>;

/** A step as a sentence in the person's language ("Reading invoices on 306 N Willow"). */
function stepText(t: ReturnType<typeof useT>, s: Step) {
  const base = `ai.step.${s.tool}`;
  if (!hasKey(base) || (s.tool === "search" && !s.query)) return t("ai.step.other");
  const what = s.collection && hasKey(`ai.col.${s.collection}`) ? t(`ai.col.${s.collection}` as never) : t("ai.col.records");
  const on = `${base}.on`;
  const vars = { what, project: s.project ?? "", query: s.query ?? "" };
  const line = s.project && hasKey(on) ? t(on as never, vars) : t(base as never, vars);
  return s.tool === "unpaid_bills" && s.query ? `${line} · ${s.query}` : line;
}

/** The live steps above an answer: open while it works, folded to "Steps (n)" when it's done (tap to open again). */
function Steps({ steps, working }: { steps: Step[]; working: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(working);
  useEffect(() => { setOpen(working); }, [working]);
  return (
    <div className="ai-steps" data-open={open}>
      <button type="button" className="ai-steps-h" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ai-steps-chev">{CHEV}</span>{t("ai.steps", { n: steps.length })}
      </button>
      {open && <ol className="ai-steps-l">
        {steps.map((s) => (
          <li key={s.id} className="ai-step" data-state={!s.done ? "run" : s.ok ? "ok" : "err"}>
            <span className="ai-step-i" aria-hidden>{!s.done ? <span className="ai-dots"><i /><i /><i /></span> : s.ok ? CHECK : X}</span>
            <span className="ai-step-t">{stepText(t, s)}</span>
          </li>))}
      </ol>}
    </div>
  );
}

export const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches;
export const shortcut = () => (typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform) ? "⌘J" : "Ctrl+J");

/** The chat itself: header, messages, composer. Used in the app's dock and in the Hub's frame (embedded). */
/** page: the full-size chat on /assistant (no close button; the page lists the past chats). openChat: the page asks
 *  for a chat (id, or null for a new one; n changes each time). onChat: tells the page which chat is showing. */
export function AssistantPanel({ companyId, onClose, context, onClearContext, focusKey, embedded = false, page = false, openChat, onChat }: {
  companyId: string; onClose?: () => void; context?: AiContext | null; onClearContext?: () => void;
  focusKey?: number; embedded?: boolean; page?: boolean; openChat?: { id: string | null; n: number }; onChat?: (id: string | null) => void;
}) {
  const t = useT();
  const lang = useLang();
  const [chat, setChat] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState<number | null>(null);
  const [think, setThink] = useState(false);   // "Think harder" for the next question only
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const sb = useRef(supabaseBrowser());

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, status]);
  useEffect(() => {
    sb.current.from("assistant_chats").select("id, title, updated_at").eq("company_id", companyId)
      .order("updated_at", { ascending: false }).limit(30).then(({ data }) => setChats((data ?? []) as Chat[]));
  }, [companyId, chat, focusKey]);
  // focus the message box when opened (not on phones: the keyboard would cover the sheet before it lands)
  useEffect(() => { if (focusKey && !isPhone()) box.current?.focus({ preventScroll: true }); }, [focusKey]);
  // grow the message box with its text, up to 6 lines
  useEffect(() => { const b = box.current; if (!b) return; b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 148) + "px"; }, [input]);

  useEffect(() => { onChat?.(chat); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [chat]);
  useEffect(() => {
    if (!openChat?.n || busy) return;
    if (openChat.id) loadChat(openChat.id); else { setChat(null); setMsgs([]); }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [openChat?.n]);

  async function loadChat(id: string) {
    if (busy) return;
    const [{ data }, { data: props }] = await Promise.all([
      sb.current.from("assistant_messages").select("role, text, created_at").eq("chat_id", id).order("id").limit(200),
      sb.current.from("assistant_proposals").select(PROPOSAL_COLS).eq("chat_id", id).order("created_at").limit(100),
    ]);
    // each card goes under the answer it came with: the first answer saved after it was made
    const rows = (data ?? []) as Row[];
    const out: Msg[] = rows.map((r) => ({ role: r.role, text: r.text }));
    for (const pr of (props ?? []) as Proposal[]) {
      let i = rows.findIndex((r) => r.role === "assistant" && r.created_at >= pr.created_at);
      if (i < 0) { for (i = out.length - 1; i >= 0 && out[i].role !== "assistant"; i--); }
      if (i < 0) { out.push({ role: "assistant", text: "" }); i = out.length - 1; }
      out[i].proposals = [...(out[i].proposals ?? []), { id: pr.id, row: pr }];
    }
    setChat(id); setMsgs(out);
  }
  async function deleteChat(id: string) {
    await sb.current.rpc("assistant_chat_delete", { p_chat: id });
    setChats((c) => c.filter((x) => x.id !== id));
    if (chat === id) { setChat(null); setMsgs([]); }
  }

  async function send() {
    const q = input.trim();
    if (!q || busy) return;
    const hard = think;
    setInput(""); setBusy(true); setStatus(t("ai.working")); setThink(false);
    setMsgs((m) => [...m, { role: "user", text: q }, { role: "assistant", text: "" }]);
    const patch = (f: (a: Msg) => Msg) => setMsgs((m) => [...m.slice(0, -1), f(m[m.length - 1])]);
    const ctl = new AbortController(); abort.current = ctl;
    try {
      const { data: { session } } = await sb.current.auth.getSession();
      if (!session) throw new Error(t("ai.signIn"));
      const r = await fetch(process.env.NEXT_PUBLIC_ASSISTANT_URL || `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/assistant`, {
        method: "POST", signal: ctl.signal,
        headers: { Authorization: `Bearer ${session.access_token}`, apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, chat_id: chat, message: q, ...(hard ? { think: true } : {}),
          ...(context ? { context: { project: context.project, tab: context.tab ?? null } } : {}) }),
      });
      if (!r.ok || !r.body) {
        const j = await r.json().catch(() => null) as { error?: string } | null;
        throw new Error(j?.error ?? t("ai.unavailable"));
      }
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ""; let stepsSeen = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const line = buf.slice(0, i).replace(/^data: /, ""); buf = buf.slice(i + 2);
          let e: { type: string; [k: string]: unknown };
          try { e = JSON.parse(line); } catch { continue; }
          if (e.type === "chat") setChat(String(e.id));
          else if (e.type === "status") { /* the steps below say it better; older functions only send this */ if (!stepsSeen) setStatus(String(e.text)); }
          else if (e.type === "step") {
            stepsSeen = true; setStatus("");
            const st: Step = { id: Number(e.id), tool: String(e.tool ?? "other"), project: typeof e.project === "string" ? e.project : undefined,
              collection: typeof e.collection === "string" ? e.collection : undefined, query: typeof e.query === "string" ? e.query : undefined };
            patch((a) => ({ ...a, steps: [...(a.steps ?? []), st] }));
          } else if (e.type === "step_done") {
            patch((a) => ({ ...a, steps: (a.steps ?? []).map((x) => (x.id === Number(e.id) ? { ...x, done: true, ok: e.ok === true } : x)) }));
            setStatus(t("ai.working"));   // the model reads what came back and decides the next step
          }
          else if (e.type === "text") { setStatus(""); patch((a) => ({ ...a, text: a.text + String(e.delta) })); }
          else if (e.type === "proposal") patch((a) => ({ ...a, proposals: [...(a.proposals ?? []), { id: String(e.id) }] }));
          else if (e.type === "error") patch((a) => ({ ...a, text: a.text + (a.text ? "\n\n" : "") + String(e.message), error: true }));
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") patch((a) => ({ ...a, text: (err as Error).message, error: true }));
    } finally { setBusy(false); setStatus(""); abort.current = null; }
  }

  const where = context ? [context.name, context.tabLabel].filter(Boolean).join(" · ") : "";
  return (
    <section className={`ai-panel${page ? " page" : ""}`} aria-label={t("ai.title")} lang={lang}>
      <header className="ai-top">
        <span className="ai-mark">{SPARK}</span>
        <strong className="ai-h">{t("ai.title")}</strong>
        <button type="button" className="ai-chip-btn" onClick={() => { if (!busy) { setChat(null); setMsgs([]); } }} disabled={busy || !msgs.length}>{t("ai.new")}</button>
        {/* the same chat, full size on the Assistant page (every chat from here is listed there too) */}
        {!page && <a className="ai-ibtn" href={chat ? `/assistant?chat=${encodeURIComponent(chat)}` : "/assistant"} target={embedded ? "_top" : undefined}
          aria-label={t("ai.full")} title={t("ai.full")}>{FULL}</a>}
        {onClose && <button type="button" className="ai-ibtn" onClick={onClose} aria-label={t("ai.close")} title={`${t("ai.close")} (Esc)`}>{X}</button>}
      </header>
      <div className="ai-body">
        {!msgs.length && (
          <div className="ai-empty">
            <div className="ai-hero">{SPARK}</div>
            <p>{t("ai.empty")}</p>
            <p className="ai-fine">{t("ai.private")}</p>
            {!page && !!chats.length && <><div className="ai-sec">{t("ai.past")}</div>
              <div className="ai-chats">
                {chats.map((c) => (
                  <div key={c.id} className="ai-chat-row">
                    <button type="button" className="ai-link" onClick={() => loadChat(c.id)}>{c.title || "…"}</button>
                    <button type="button" className="ai-x" onClick={() => deleteChat(c.id)} aria-label={t("ai.del")} title={t("ai.del")}>{X}</button>
                  </div>))}
              </div></>}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`ai-msg ${m.role} ${m.error ? "err" : ""}`}>
            {!!m.steps?.length && <Steps steps={m.steps} working={busy && i === msgs.length - 1} />}
            {m.role === "assistant" && !m.error ? (m.text || !m.steps?.length ? <Markdown text={m.text} className="ai-text md" /> : null) : <div className="ai-text">{m.text}</div>}
            {m.proposals?.map((p) => <ProposalCard key={p.id} id={p.id} initial={p.row} />)}
            {m.role === "assistant" && !m.error && m.text && !(busy && i === msgs.length - 1) && (
              <div className="ai-acts">
                <button type="button" className="ai-act" aria-label={copied === i ? t("ai.copied") : t("ai.copy")} title={copied === i ? t("ai.copied") : t("ai.copy")}
                  onClick={() => { navigator.clipboard?.writeText(m.text).then(() => { setCopied(i); setTimeout(() => setCopied((c) => (c === i ? null : c)), 1600); }, () => {}); }}>
                  {copied === i ? CHECK : COPY}
                </button>
              </div>)}
          </div>))}
        {status && <div className="ai-status"><span className="ai-dots" aria-hidden><i /><i /><i /></span>{status}</div>}
        <div ref={end} />
      </div>
      <form className="ai-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {where && (
          <div className="ai-about" title={t("ai.aboutTip")}>
            <span className="ai-about-k">{t("ai.about")}</span><span className="ai-about-v">{where}</span>
            {onClearContext && <button type="button" className="ai-about-x" onClick={onClearContext} aria-label={t("ai.aboutRemove")} title={t("ai.aboutRemove")}>{X}</button>}
          </div>
        )}
        <div className="ai-opts">
          <button type="button" role="switch" aria-checked={think} className="ai-think" onClick={() => setThink((v) => !v)} disabled={busy}
            title={t("ai.thinkTip")}><span className="ai-think-k" aria-hidden />{t("ai.think")}</button>
        </div>
        <div className="ai-compose">
          <textarea ref={box} rows={1} value={input} maxLength={20000} placeholder={t("ai.ph")} aria-label={t("ai.ph")}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          {busy ? <button type="button" className="ai-send stop" onClick={() => abort.current?.abort()} aria-label={t("ai.stop")} title={t("ai.stop")}>{STOP}</button>
                : <button type="submit" className="ai-send" disabled={!input.trim()} aria-label={t("ai.send")} title={t("ai.send")}>{UP}</button>}
        </div>
      </form>
    </section>
  );
}

/** Drag-down-to-close for the phone sheet (the handle). A tap without moving closes too. */
export function useSheetDrag(dock: React.RefObject<HTMLElement | null>, scrim: React.RefObject<HTMLElement | null>, close: () => void) {
  const st = useRef<{ y: number; t: number; dy: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button:not(.ai-grab)")) return;
    st.current = { y: e.clientY, t: performance.now(), dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (dock.current) dock.current.style.transition = "none";
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = st.current; if (!s || !dock.current) return;
    s.dy = Math.max(0, e.clientY - s.y);
    dock.current.style.transform = `translateY(${s.dy}px)`;
    if (scrim.current) scrim.current.style.opacity = String(Math.max(0, 1 - s.dy / dock.current.offsetHeight));
  };
  const onPointerUp = () => {
    const s = st.current; st.current = null; if (!s || !dock.current) return;
    const v = s.dy / Math.max(1, performance.now() - s.t);   // px per ms
    dock.current.style.transition = ""; dock.current.style.transform = "";
    if (scrim.current) scrim.current.style.opacity = "";
    if (s.dy < 6 || s.dy > 120 || v > 0.6) close();         // tap, far enough, or a flick
  };
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp };
}

/** The top-bar button and the panel it opens (website pages). */
export default function AssistantBar({ companyId }: { companyId: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);   // the panel loads on first open, then stays (keeps the chat)
  const [focusKey, setFocusKey] = useState(0);
  const [keys, setKeys] = useState("Ctrl+J");
  const btn = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);

  const show = useCallback((v: boolean) => {
    setOpen(v);
    if (v) { setMounted(true); setFocusKey((k) => k + 1); }
    else if (dock.current?.contains(document.activeElement)) btn.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => setKeys(shortcut()), []);
  useEffect(() => {
    document.documentElement.classList.toggle("ai-open", open);
    return () => document.documentElement.classList.remove("ai-open");
  }, [open]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j") { e.preventDefault(); show(!open); return; }
      if (e.key !== "Escape" || !open || e.defaultPrevented) return;
      // Esc belongs to whatever is on top: a drawer, the search box or a dialog closes first
      const inPanel = dock.current?.contains(document.activeElement);
      if (inPanel || !document.querySelector(".drawer, .qs-wrap, .h-dialog-wrap, [role=dialog][aria-modal=true]")) show(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, show]);
  // The menu's "Assistant" (side menu, top menu, phone bar) opens this side chat instead of leaving the page
  // (owner 2026-12-09). The chat is saved, so it's on the Assistant page too; ⤢ in the chat opens it there.
  // Cmd/Ctrl-click or middle-click still opens the page; on the Assistant page itself the link works as usual.
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || dock.current?.contains(a)) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname !== "/assistant" || u.search || location.pathname === "/assistant") return;
      e.preventDefault(); e.stopPropagation();
      show(true);
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [show]);
  const drag = useSheetDrag(dock, scrim, () => show(false));

  return (
    <>
      <button ref={btn} type="button" className="gask" onClick={() => show(!open)} aria-expanded={open} aria-controls="ai-dock"
        aria-label={t("ai.askTip", { keys })} title={t("ai.askTip", { keys })}>
        {SPARK}<span>{t("ai.ask")}</span>
      </button>
      {mounted && createPortal(<>
        <div ref={scrim} className="ai-scrim" data-open={open} onClick={() => show(false)} aria-hidden />
        <div ref={dock} id="ai-dock" className="ai-dock" data-open={open} inert={!open}>
          <div className="ai-grab" role="button" tabIndex={-1} aria-label={t("ai.handle")} {...drag}><span /></div>
          <AssistantPanel companyId={companyId} onClose={() => show(false)} focusKey={focusKey} />
        </div>
      </>, document.body)}
    </>
  );
}
