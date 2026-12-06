"use client";
// The assistant chat (plan-assistant-phase1 §2a). A button on every page opens a side panel.
// Answers stream from the `assistant` Edge Function, called with the person's own login, so it sees only what they may.
// It never changes anything itself: changes come back as suggestions that the owner/admin approves in /inbox.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";

type Msg = { role: "user" | "assistant"; text: string; proposals?: { id: string; summary: string }[]; error?: boolean };
type Chat = { id: string; title: string; updated_at: string };

const T = {
  en: { open: "Assistant", title: "Assistant", ph: "Ask about a job, a bill, a draw, the schedule…", send: "Send", stop: "Stop",
        new: "New chat", past: "Past chats", empty: "Ask anything about your projects. I read the Hub (only what you can see) and can look things up on the web. I never change anything myself: I make suggestions for the owner to approve.",
        sugg: "Suggestion waiting for approval", inbox: "Open the inbox", working: "Working…", private: "Your chats are private to you and are erased after a while without use (the owner sets how long).",
        close: "Close", del: "Delete chat" },
  es: { open: "Asistente", title: "Asistente", ph: "Pregunta sobre una obra, una factura, un draw, el calendario…", send: "Enviar", stop: "Parar",
        new: "Chat nuevo", past: "Chats anteriores", empty: "Pregunta lo que quieras sobre tus proyectos. Leo el Hub (solo lo que tú puedes ver) y puedo buscar en internet. Nunca cambio nada yo mismo: hago sugerencias que el dueño aprueba.",
        sugg: "Sugerencia esperando aprobación", inbox: "Abrir la bandeja", working: "Trabajando…", private: "Tus chats son privados y se borran después de un tiempo sin uso (lo decide el dueño).",
        close: "Cerrar", del: "Borrar chat" },
};

export default function Assistant({ companyId, lang, canApprove }: { companyId: string; lang: "en" | "es"; canApprove: boolean }) {
  const t = T[lang];
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const sb = useRef(supabaseBrowser());

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, status]);
  useEffect(() => {
    if (!open) return;
    sb.current.from("assistant_chats").select("id, title, updated_at").eq("company_id", companyId)
      .order("updated_at", { ascending: false }).limit(30).then(({ data }) => setChats((data ?? []) as Chat[]));
  }, [open, companyId, chat]);

  async function loadChat(id: string) {
    if (busy) return;
    const { data } = await sb.current.from("assistant_messages").select("role, text").eq("chat_id", id).order("id").limit(200);
    setChat(id); setMsgs((data ?? []) as Msg[]);
  }
  async function deleteChat(id: string) {
    await sb.current.rpc("assistant_chat_delete", { p_chat: id });
    setChats((c) => c.filter((x) => x.id !== id));
    if (chat === id) { setChat(null); setMsgs([]); }
  }

  async function send() {
    const q = input.trim();
    if (!q || busy) return;
    setInput(""); setBusy(true); setStatus(t.working);
    setMsgs((m) => [...m, { role: "user", text: q }, { role: "assistant", text: "" }]);
    const patch = (f: (a: Msg) => Msg) => setMsgs((m) => [...m.slice(0, -1), f(m[m.length - 1])]);
    const ctl = new AbortController(); abort.current = ctl;
    try {
      const { data: { session } } = await sb.current.auth.getSession();
      if (!session) throw new Error(lang === "es" ? "Vuelve a iniciar sesión." : "Please sign in again.");
      const r = await fetch(process.env.NEXT_PUBLIC_ASSISTANT_URL || `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/assistant`, {
        method: "POST", signal: ctl.signal,
        headers: { Authorization: `Bearer ${session.access_token}`, apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, chat_id: chat, message: q }),
      });
      if (!r.ok || !r.body) {
        const j = await r.json().catch(() => null) as { error?: string } | null;
        throw new Error(j?.error ?? (lang === "es" ? "El asistente no está disponible." : "The assistant isn't available right now."));
      }
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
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
          else if (e.type === "status") setStatus(String(e.text));
          else if (e.type === "text") { setStatus(""); patch((a) => ({ ...a, text: a.text + String(e.delta) })); }
          else if (e.type === "proposal") patch((a) => ({ ...a, proposals: [...(a.proposals ?? []), { id: String(e.id), summary: String(e.summary ?? "") }] }));
          else if (e.type === "error") patch((a) => ({ ...a, text: a.text + (a.text ? "\n\n" : "") + String(e.message), error: true }));
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") patch((a) => ({ ...a, text: (err as Error).message, error: true }));
    } finally { setBusy(false); setStatus(""); abort.current = null; }
  }

  if (!open) return <button className="ai-fab" onClick={() => setOpen(true)} aria-label={t.open}>✦ <span className="hide-sm">{t.open}</span></button>;
  return (
    <aside className="ai-panel" role="dialog" aria-label={t.title}>
      <div className="ai-top">
        <strong>✦ {t.title}</strong>
        <span className="spacer" />
        <button className="btn sm" onClick={() => { if (!busy) { setChat(null); setMsgs([]); } }} disabled={busy}>{t.new}</button>
        <button className="btn sm" onClick={() => setOpen(false)} aria-label={t.close}>✕</button>
      </div>
      <div className="ai-body">
        {!msgs.length && (
          <div className="ai-empty">
            <p>{t.empty}</p>
            <p className="muted">{t.private}</p>
            {!!chats.length && <><div className="section-title">{t.past}</div>
              {chats.map((c) => (
                <div key={c.id} className="ai-chat-row">
                  <button className="ai-link" onClick={() => loadChat(c.id)}>{c.title || "…"}</button>
                  <button className="ai-x" onClick={() => deleteChat(c.id)} aria-label={t.del} title={t.del}>✕</button>
                </div>))}</>}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`ai-msg ${m.role} ${m.error ? "err" : ""}`}>
            <div className="ai-text">{m.text}</div>
            {m.proposals?.map((p) => (
              <div key={p.id} className="ai-sugg">
                <span>⏳ {t.sugg}: {p.summary}</span>
                {canApprove && <Link href="/inbox" className="ai-link">{t.inbox}</Link>}
              </div>))}
          </div>))}
        {status && <div className="ai-status muted">{status}</div>}
        <div ref={end} />
      </div>
      <form className="ai-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea className="input" rows={2} value={input} maxLength={20000} placeholder={t.ph}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        {busy ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>{t.stop}</button>
              : <button type="submit" className="btn primary" disabled={!input.trim()}>{t.send}</button>}
      </form>
    </aside>
  );
}
