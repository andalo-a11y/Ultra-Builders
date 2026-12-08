"use client";
// Messages (migration 0029; plan docs/plans/messaging-and-plan-markup.md §3–§4): the list of chats, one chat, chat
// info and "New chat", phone first. Every read and write is a database function called with the person's own login;
// the database decides who may read, post, edit, remove or export (0029). Message text is only ever rendered as text
// (React), never as HTML.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useLang, useT } from "@/components/I18n";
import { saveMsgPrefs } from "@/app/actions";
import { fmtDate, fmtTimeOf, type Key } from "@/lib/i18n";
import {
  EDIT_MINUTES, MAX_BODY, MAX_FILE, clientKey, convHref, errKey, fileType, linkHref, looksLikeC3, mentionsIn, rpc, uploadFile,
  type ConvRow, type Msg, type MsgProject, type Opened, type Person,
} from "@/lib/messages";
import PushCard from "./PushCard";

type Props = { projects: MsgProject[]; me: string; current: string | null; view: "list" | "chat" | "new"; noticeSeen: boolean; preview: "on" | "off"; startProject?: string | null };

// ---------- outbox (phone): text messages wait here until the database has them; same id on every retry ----------
type Out = { key: string; conv: string; body: string; reply: string | null; mentions: string[]; at: string; error?: Key };
const OUTBOX = "ub-msg-outbox";
const readOut = (): Out[] => { try { const v = JSON.parse(localStorage.getItem(OUTBOX) || "[]"); return Array.isArray(v) ? v.slice(0, 200) : []; } catch { return []; } };
const writeOut = (v: Out[]) => { try { localStorage.setItem(OUTBOX, JSON.stringify(v.slice(0, 200))); } catch { /* full or private mode */ } };

// ---------- attachments waiting in the composer (owner request 2026-12-08: picking a file must never send) ----------
// A picked photo, file, pasted picture, dropped file or recorded voice note becomes a chip here, kept only in this
// page's memory. Nothing is uploaded until Send: removing a chip or leaving the chat leaves nothing on the server
// (0029 lets nobody but the office delete a stored file, so uploading early would leave files no one can clear).
// On Send each chip is uploaded (msg_new_file -> storage -> msg_file_done) and then one msg_send carries the text and
// every file. A chip that uploaded keeps its id, so pressing Send again after a failure doesn't upload it twice.
const MAX_FILES = 10;   // msg_send: up to 10 files per message
type Pending = { key: string; file: File; type: string; seconds: number | null; url: string | null; state: "ready" | "uploading" | "done" | "failed"; id?: string };

const ICON = {
  back: "M15 18l-6-6 6-6", send: "M4 12l16-8-6 16-2-7z", clip: "M20 11.5l-8.2 8.2a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8",
  mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3", info: "M12 8h.01M11 12h1v5h1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  plus: "M12 5v14M5 12h14", more: "M6 12h.01M12 12h.01M18 12h.01", x: "M6 6l12 12M18 6 6 18", search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
};
const Svg = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

export default function Messages({ projects, me, current, view, noticeSeen, preview, startProject = null }: Props) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const [notice, setNotice] = useState(!noticeSeen);
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const companies = useMemo(() => [...new Set(projects.map((p) => p.company))], [projects]);
  const [convs, setConvs] = useState<ConvRow[] | null>(null);
  const loadList = useCallback(async () => {
    const all: ConvRow[] = [];
    for (const c of companies) {
      const r = await rpc<ConvRow[]>(sb, "msg_conversations", { p_company: c, p_project: null, p_all: false });
      if (r.data) all.push(...r.data);
    }
    setConvs(all);
  }, [sb, companies]);
  useEffect(() => { loadList(); const i = setInterval(() => { if (!document.hidden) loadList(); }, 20000); return () => clearInterval(i); }, [loadList]);
  // live pings (ids only): Supabase Realtime private channel "inbox:<me>"; polling above covers anything missed
  useEffect(() => {
    let ch: ReturnType<typeof sb.channel> | null = null;
    (async () => {
      try {
        const { data } = await sb.auth.getSession();
        if (data.session) await sb.realtime.setAuth(data.session.access_token);
        ch = sb.channel(`inbox:${me}`, { config: { private: true } }).on("broadcast", { event: "msg" }, () => { loadList(); window.dispatchEvent(new Event("ub-msg-ping")); }).subscribe();
      } catch { /* realtime not available: polling only */ }
    })();
    return () => { if (ch) sb.removeChannel(ch); };
  }, [sb, me, loadList]);

  const closeNotice = () => { setNotice(false); saveMsgPrefs({ msgNotice: true }); };

  return (
    <div className={`mg-shell mg-v-${view}`}>
      <aside className="mg-list" aria-label={t("msg.title")}>
        <ConvList convs={convs} byId={byId} current={current} projects={projects} preview={preview} />
      </aside>
      <section className="mg-main">
        {view === "chat" && current ? <Chat key={current} id={current} me={me} byId={byId} onChange={loadList} />
          : view === "new" ? <NewChat projects={projects} start={startProject} />
          : <div className="mg-empty"><Svg d={ICON.send} size={34} /><p>{t("msg.pick")}</p></div>}
      </section>
      {notice && (
        <div className="mg-modal-scrim">
          <div className="mg-modal" role="dialog" aria-modal="true" aria-labelledby="mg-notice-h">
            <h2 id="mg-notice-h">{t("msg.notice.title")}</h2>
            <p>{t("msg.notice.body")}</p>
            <ul><li>{t("msg.notice.c3")}</li><li>{t("msg.notice.edit")}</li><li>{t("msg.notice.keep")}</li></ul>
            <button type="button" className="btn primary block" onClick={closeNotice}>{t("msg.notice.ok")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- the list ----------
function ConvList({ convs, byId, current, projects, preview }: { convs: ConvRow[] | null; byId: Map<string, MsgProject>; current: string | null; projects: MsgProject[]; preview: "on" | "off" }) {
  const t = useT(); const lang = useLang();
  const [q, setQ] = useState(""); const [proj, setProj] = useState(""); const [menu, setMenu] = useState(false);
  const managerOf = projects.filter((p) => p.manager);
  const rows = (convs ?? []).filter((c) => (!proj || c.project === proj) && (!q || [title(c, byId, t), c.last?.text ?? "", c.last?.name ?? ""].join(" ").toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
  return (
    <>
      <div className="mg-head">
        <h1>{t("msg.title")}</h1>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="mg-ib" aria-label={t("msg.menu")} aria-expanded={menu} onClick={() => setMenu(!menu)}><Svg d={ICON.more} /></button>
          <Link href="/messages/new" className="mg-ib primary" aria-label={t("msg.new")} title={t("msg.new")}><Svg d={ICON.plus} /></Link>
        </div>
      </div>
      {menu && (
        <div className="mg-menu-card">
          <PushCard preview={preview} />
          {managerOf.length > 0 && (
            <div className="mg-links">
              <Link href="/messages/oversight" className="btn sm">{t("msg.oversight.title")}</Link>
              {managerOf.length === 1 ? <Link href={`/messages/settings/${managerOf[0].id}`} className="btn sm">{t("msg.settings.title")}</Link>
                : <Link href="/messages/settings" className="btn sm">{t("msg.settings.title")}</Link>}
            </div>
          )}
        </div>
      )}
      <div className="mg-filters">
        <label className="mg-search"><Svg d={ICON.search} size={16} /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("msg.search")} aria-label={t("msg.search")} /></label>
        {projects.length > 1 && (
          <select className="input" value={proj} onChange={(e) => setProj(e.target.value)} aria-label={t("msg.filterProject")}>
            <option value="">{t("msg.allProjects")}</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
      </div>
      {convs === null ? <p className="faint mg-pad">{t("msg.loading")}</p>
        : rows.length === 0 ? (
          <div className="mg-pad mg-none">
            <p>{t("msg.noneYet")}</p>
            {projects.length > 0 && <Link className="btn primary" href="/messages/new">{t("msg.new")}</Link>}
          </div>
        ) : (
          <ul className="mg-rows">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={convHref(c.id)} className="mg-row" aria-current={c.id === current ? "page" : undefined} data-conv={c.id}>
                  <span className={`mg-av k-${c.kind}`} aria-hidden>{avatar(c, byId)}</span>
                  <span className="mg-row-mid">
                    <span className="mg-row-top"><b>{title(c, byId, t)}</b>{c.last && <time>{when(lang, c.last.at)}</time>}</span>
                    <span className="mg-row-sub">
                      <span className="mg-proj">{byId.get(c.project)?.name}</span>
                      {c.last && <span className="mg-last">{c.last.name.split(" ")[0]}: {c.last.text || (c.last.files ? t("msg.attachment") : t("msg.deletedShort"))}</span>}
                    </span>
                  </span>
                  {c.muted && <span className="mg-muted" title={t("msg.muted")} aria-label={t("msg.muted")}>🔕</span>}
                  {c.unread > 0 && <span className="mg-badge" aria-label={t("msg.unreadN", { n: c.unread })}>{c.unread > 99 ? "99+" : c.unread}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
function title(c: { kind: string; title: string | null; project: string; others?: string[] | null }, byId: Map<string, MsgProject>, t: ReturnType<typeof useT>) {
  if (c.kind === "everyone") return t("msg.everyoneOn", { project: byId.get(c.project)?.name ?? "" });
  if (c.title) return c.title;
  return (c.others ?? []).join(", ") || t("msg.justYou");
}
const avatar = (c: ConvRow, byId: Map<string, MsgProject>) => {
  const s = c.kind === "everyone" ? byId.get(c.project)?.name ?? "#" : c.title ?? (c.others ?? [])[0] ?? "?";
  return s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "#";
};
function when(lang: "en" | "es", at: string) {
  const d = new Date(at), now = new Date();
  return d.toDateString() === now.toDateString() ? fmtTimeOf(lang, d) : fmtDate(lang, d, { month: "short", day: "numeric" });
}

// ---------- one chat ----------
function Chat({ id, me, byId, onChange }: { id: string; me: string; byId: Map<string, MsgProject>; onChange: () => void }) {
  const t = useT(); const lang = useLang(); const router = useRouter();
  const [sb] = useState(supabaseBrowser);
  const [data, setData] = useState<Opened | null>(null);
  const [project, setProject] = useState<string | null>(null);
  const [err, setErr] = useState<Key | null>(null);
  const [gone, setGone] = useState(false);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [seenFor, setSeenFor] = useState<string | null>(null);
  const [info, setInfo] = useState(false);
  const [out, setOut] = useState<Out[]>([]);
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState<{ r: MediaRecorder; start: number; chunks: Blob[] } | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [drag, setDrag] = useState(false);
  const pendingRef = useRef<Pending[]>([]);
  pendingRef.current = pending;
  const sendKey = useRef<string | null>(null);   // same outbox id on every retry of one message with files
  const [recSec, setRecSec] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastCount = useRef(0);

  const load = useCallback(async () => {
    const r = await rpc<Opened>(sb, "msg_open", { p_conversation: id, p_before: null, p_limit: 200 });
    if (r.error) { setGone(true); return; }
    setData(r.data);
    if (r.data?.conversation.access === "member") { await rpc(sb, "msg_mark_read", { p_conversation: id }); onChange(); dispatchEvent(new Event("ub-msg-read")); }
  }, [sb, id, onChange]);
  useEffect(() => {
    load();
    const i = setInterval(() => { if (!document.hidden) load(); }, 5000);
    const ping = () => load();
    addEventListener("ub-msg-ping", ping);
    return () => { clearInterval(i); removeEventListener("ub-msg-ping", ping); };
  }, [load]);
  useEffect(() => { if (data?.conversation.project) setProject(data.conversation.project); }, [data]);
  useEffect(() => { const n = data?.messages.length ?? 0; if (n !== lastCount.current) { lastCount.current = n; endRef.current?.scrollIntoView({ block: "end" }); } }, [data]);

  // outbox: send what's waiting for this chat; keep retrying while offline
  const flush = useCallback(async () => {
    const all = readOut(); let changed = false;
    for (const o of all.filter((x) => x.conv === id && !x.error)) {
      const r = await rpc<string>(sb, "msg_send", { p_conversation: o.conv, p_body: o.body, p_files: [], p_link: null, p_mentions: o.mentions, p_reply_to: o.reply, p_client_key: o.key });
      if (!r.error) { writeOut(readOut().filter((x) => x.key !== o.key)); changed = true; }
      else if (r.error.code) { writeOut(readOut().map((x) => x.key === o.key ? { ...x, error: errKey(r.error) } : x)); changed = true; }
      else break;   // no answer: offline, try again later
    }
    setOut(readOut().filter((x) => x.conv === id));
    if (changed) load();
  }, [sb, id, load]);
  useEffect(() => { flush(); const i = setInterval(flush, 10000); addEventListener("online", flush); return () => { clearInterval(i); removeEventListener("online", flush); }; }, [flush]);

  const proj = project ? byId.get(project) : undefined;
  const conv = data?.conversation;
  const members = conv?.members ?? [];
  const nameOf = (u: string) => members.find((m) => m.id === u)?.name ?? "";
  const canPost = conv && !(conv.access === "oversight" && conv.kind === "direct");
  const manager = !!proj?.manager;

  // add picked / pasted / dropped / recorded files to the composer as chips; never sends
  function addFiles(list: FileList | File[], seconds?: number) {
    setErr(null);
    const room = MAX_FILES - pendingRef.current.length;
    const all = Array.from(list);
    if (all.length > room) setErr("msg.err.tooMany");
    const add: Pending[] = [];
    for (const f of all.slice(0, Math.max(0, room))) {
      const type = fileType(f);
      if (!type) { setErr("msg.err.type"); continue; }
      if (!type.startsWith("image/") && f.size > MAX_FILE) { setErr("msg.err.big"); continue; }
      const url = /^image\/(jpeg|png|webp|gif)$/.test(type) ? URL.createObjectURL(f) : null;
      add.push({ key: clientKey(), file: f, type, seconds: seconds ?? null, url, state: "ready" });
    }
    if (add.length) { pendingRef.current = [...pendingRef.current, ...add]; setPending(pendingRef.current); sendKey.current = null; }
  }
  function removeFile(key: string) {
    const x = pendingRef.current.find((p) => p.key === key);
    if (x?.url) URL.revokeObjectURL(x.url);
    pendingRef.current = pendingRef.current.filter((p) => p.key !== key);
    setPending(pendingRef.current); sendKey.current = null;
  }
  // leaving the chat: drop the local previews (nothing was uploaded)
  useEffect(() => () => { for (const p of pendingRef.current) if (p.url) URL.revokeObjectURL(p.url); }, []);
  const mark = (key: string, v: Partial<Pending>) => { pendingRef.current = pendingRef.current.map((x) => x.key === key ? { ...x, ...v } : x); setPending(pendingRef.current); };

  async function send() {
    setErr(null);
    if (busy) return;
    const body = text.trim();
    const files = pendingRef.current;
    if (!body && !files.length) return;
    if (body.length > MAX_BODY) return setErr("msg.err.long");
    if (looksLikeC3(body)) return setErr("msg.err.c3");
    if (editing) {
      setBusy(true);
      const r = await rpc(sb, "msg_edit", { p_message: editing.id, p_body: body });
      setBusy(false);
      if (r.error) return setErr(errKey(r.error));
      setEditing(null); setText(""); load(); return;
    }
    const mentions = mentionsIn(body, members.filter((m) => m.id !== me));
    if (!files.length) {
      const o: Out = { key: clientKey(), conv: id, body, reply: reply?.id ?? null, mentions, at: new Date().toISOString() };
      writeOut([...readOut(), o]); setOut(readOut().filter((x) => x.conv === id));
      setText(""); setReply(null);
      flush(); return;
    }
    // text + files: upload each chip (once), then one message with all of them
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const p of files) {
        if (p.id) { ids.push(p.id); continue; }
        mark(p.key, { state: "uploading" });
        const r = await uploadFile(sb, id, p.file, p.file.name, p.type, p.seconds);
        if ("error" in r) { mark(p.key, { state: "failed" }); setErr(r.error); return; }   // keep everything; Send again retries, the x drops it
        mark(p.key, { state: "done", id: r.id });
        ids.push(r.id);
      }
      sendKey.current ??= clientKey();
      const r = await rpc(sb, "msg_send", { p_conversation: id, p_body: body, p_files: ids, p_link: null, p_mentions: mentions, p_reply_to: reply?.id ?? null, p_client_key: sendKey.current });
      if (r.error) { setErr(errKey(r.error)); return; }
      for (const p of files) if (p.url) URL.revokeObjectURL(p.url);
      pendingRef.current = []; setPending([]); sendKey.current = null; setText(""); setReply(null); load();
    } finally { setBusy(false); }
  }
  // voice note: tap to record, tap again to stop; it waits in the composer as a chip until Send (up to 10 minutes)
  async function voice() {
    if (rec) { rec.r.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const st = { r, start: Date.now(), chunks: [] as Blob[] };
      r.ondataavailable = (e) => { if (e.data.size) st.chunks.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach((x) => x.stop()); setRec(null);
        const type = (r.mimeType || mime || "audio/webm").split(";")[0];
        const secs = Math.max(1, Math.min(600, Math.round((Date.now() - st.start) / 1000)));
        const f = new File(st.chunks, `voice-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${type === "audio/mp4" ? "m4a" : "webm"}`, { type: type === "audio/mp4" ? "audio/x-m4a" : type });
        addFiles([f], secs);
      };
      r.start(); setRec(st);
    } catch { setErr("msg.err.mic"); }
  }
  useEffect(() => {
    if (!rec) return;
    const i = setInterval(() => { const s = Math.round((Date.now() - rec.start) / 1000); setRecSec(s); if (s >= 600) rec.r.stop(); }, 500);
    return () => clearInterval(i);
  }, [rec]);

  async function act(m: Msg, what: "reply" | "copy" | "edit" | "delete" | "report" | "remove") {
    setMenuFor(null); setErr(null);
    if (what === "reply") { setReply(m); return; }
    if (what === "copy") { try { await navigator.clipboard.writeText(m.body); } catch { /* not allowed */ } return; }
    if (what === "edit") { setEditing(m); setText(m.body); return; }
    if (what === "delete") {
      if (!confirm(t("msg.confirmDelete"))) return;
      const r = await rpc(sb, "msg_delete", { p_message: m.id }); if (r.error) setErr(errKey(r.error)); load(); return;
    }
    if (what === "report") {
      const why = prompt(t("msg.reportWhy"))?.trim(); if (!why) return;
      const r = await rpc(sb, "msg_report", { p_message: m.id, p_reason: why.slice(0, 500) }); setErr(r.error ? errKey(r.error) : "msg.reported"); return;
    }
    if (what === "remove") {
      const why = prompt(t("msg.removeWhy"))?.trim(); if (!why) return;
      const r = await rpc(sb, "msg_redact", { p_message: m.id, p_reason: why.slice(0, 200) });
      if (r.error) return setErr(errKey(r.error));
      // the stored files of a removed message are deleted for good (storage rule: managers, removed files only)
      if (m.files.length && proj) await sb.storage.from("message-files").remove(m.files.map((f) => `${proj.company}/${id}/${f.id}`));
      load();
    }
  }
  const recent = (m: Msg) => Date.now() - new Date(m.at).getTime() < EDIT_MINUTES * 60000;

  if (gone) return <div className="mg-empty"><p>{t("msg.gone")}</p><Link className="btn" href="/messages">{t("msg.back")}</Link></div>;
  const list = data?.messages ?? [];
  const readers = (m: Msg) => (data?.reads ?? []).filter((r) => r.at >= m.at && r.user !== m.author);
  let lastDay = "";
  return (
    <div className={`mg-chat ${drag ? "mg-drag" : ""}`}
      onDragOver={(e) => { if (canPost && !editing && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { setDrag(false); if (!canPost || editing || !e.dataTransfer.files.length) return; e.preventDefault(); addFiles(e.dataTransfer.files); }}>
      <header className="mg-chat-head">
        <Link href="/messages" className="mg-ib mg-back" aria-label={t("msg.back")}><Svg d={ICON.back} /></Link>
        <button type="button" className="mg-chat-title" onClick={() => setInfo(true)}>
          <b>{conv ? title({ kind: conv.kind, title: conv.title, project: project ?? "", others: members.filter((x) => x.id !== me).map((x) => x.name) }, byId, t) : "…"}</b>
          <small>{proj?.name}{conv && conv.kind !== "direct" ? ` · ${t("msg.peopleN", { n: members.length })}` : ""}</small>
        </button>
        <button type="button" className="mg-ib" aria-label={t("msg.info")} onClick={() => setInfo(true)}><Svg d={ICON.info} /></button>
      </header>
      {conv?.access === "oversight" && <div className="mg-banner" role="note">{conv.kind === "direct" ? t("msg.oversightDirect") : t("msg.oversightGroup")}</div>}
      <div className="mg-msgs" aria-live="polite">
        {data === null && <p className="faint mg-pad">{t("msg.loading")}</p>}
        {list.map((m) => {
          const day = new Date(m.at).toDateString();
          const sep = day !== lastDay ? (lastDay = day, <div key={"d" + m.id} className="mg-day"><span>{fmtDate(lang, m.at, { weekday: "short", month: "short", day: "numeric" })}</span></div>) : null;
          const quoted = m.replyTo ? list.find((x) => x.id === m.replyTo) : null;
          const seen = m.mine ? readers(m) : [];
          const lh = linkHref(m.link, project ?? "", proj?.hubRef ?? null);
          return [sep, (
            <div key={m.id} className={`mg-b ${m.mine ? "mine" : ""} ${m.kind === "system" ? "sys" : ""}`} data-msg={m.id}
              onContextMenu={(e) => { e.preventDefault(); setMenuFor(m.id); }}
              onPointerDown={(e) => { if (e.pointerType !== "mouse") { const tm = setTimeout(() => setMenuFor(m.id), 450); const up = () => { clearTimeout(tm); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); }; addEventListener("pointerup", up); addEventListener("pointercancel", up); } }}>
              {!m.mine && <div className="mg-who">{m.name}</div>}
              {quoted && <div className="mg-quote"><b>{quoted.name}</b><span>{quoted.deleted || quoted.removed ? t("msg.deletedShort") : quoted.body.slice(0, 140)}</span></div>}
              {m.removed ? <p className="mg-gone">{t("msg.removedNote")}</p>
                : m.deleted ? <p className="mg-gone">{t("msg.deletedNote")}</p>
                : <>
                  {m.body && <p className="mg-text">{m.body}</p>}
                  {m.files.length > 0 && <div className={`mg-files n${Math.min(m.files.length, 3)}`}>{m.files.map((f) => <Attachment key={f.id} f={f} />)}</div>}
                  {m.link && (lh ? <Link className="mg-linkcard" href={lh}>{t(`msg.link.${m.link.type}` as Key)}</Link> : <span className="mg-linkcard">{t(`msg.link.${m.link.type}` as Key)}</span>)}
                </>}
              {manager && m.earlier && m.earlier.length > 0 && (
                <details className="mg-earlier"><summary>{t("msg.earlier")}</summary>
                  {m.earlier.map((r, i) => <p key={i}><small>{r.action === "delete" ? t("msg.earlierDeleted") : t("msg.earlierEdited")} · {fmtTimeOf(lang, r.at)}</small><br />{r.text}</p>)}
                </details>
              )}
              <div className="mg-meta">
                <time dateTime={m.at}>{fmtTimeOf(lang, m.at)}</time>{m.edited && !m.deleted && <span> · {t("msg.edited")}</span>}
                {m.mine && <button type="button" className="mg-ticks" aria-label={seen.length ? t("msg.seenByN", { n: seen.length }) : t("msg.sent")} onClick={() => setSeenFor(seenFor === m.id ? null : m.id)}>{seen.length ? "✓✓" : "✓"}</button>}
                <button type="button" className="mg-dots" aria-label={t("msg.actions")} onClick={() => setMenuFor(menuFor === m.id ? null : m.id)}>⋯</button>
              </div>
              {seenFor === m.id && (
                <div className="mg-seen">{seen.length ? seen.map((r) => <div key={r.user}>{nameOf(r.user) || "—"} · {fmtTimeOf(lang, r.at)}</div>) : t("msg.notSeen")}</div>
              )}
              {menuFor === m.id && (
                <div className="mg-pop" role="menu">
                  {!m.deleted && !m.removed && canPost && <button role="menuitem" onClick={() => act(m, "reply")}>{t("msg.reply")}</button>}
                  {!m.deleted && !m.removed && m.body && <button role="menuitem" onClick={() => act(m, "copy")}>{t("msg.copy")}</button>}
                  {m.mine && !m.deleted && !m.removed && recent(m) && m.kind === "text" && <button role="menuitem" onClick={() => act(m, "edit")}>{t("msg.edit")}</button>}
                  {m.mine && !m.deleted && !m.removed && recent(m) && m.kind === "text" && <button role="menuitem" onClick={() => act(m, "delete")}>{t("msg.delete")}</button>}
                  {!m.mine && !m.removed && <button role="menuitem" onClick={() => act(m, "report")}>{t("msg.report")}</button>}
                  {manager && !m.removed && <button role="menuitem" className="bad" onClick={() => act(m, "remove")}>{t("msg.remove")}</button>}
                  <button role="menuitem" onClick={() => setMenuFor(null)}>{t("msg.cancel")}</button>
                </div>
              )}
            </div>
          )];
        })}
        {out.map((o) => (
          <div key={o.key} className="mg-b mine pending" data-pending={o.key}>
            <p className="mg-text">{o.body}</p>
            <div className="mg-meta">{o.error ? <span className="mg-err">{t(o.error)}</span> : <span title={t("msg.waiting")}>🕓 {t("msg.waiting")}</span>}
              {o.error && <button type="button" className="mg-dots" onClick={() => { writeOut(readOut().filter((x) => x.key !== o.key)); setOut(readOut().filter((x) => x.conv === id)); }}>{t("msg.discard")}</button>}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {canPost ? (
        <footer className="mg-compose">
          {(reply || editing) && (
            <div className="mg-replying">
              <span><b>{editing ? t("msg.editing") : t("msg.replyingTo", { name: reply!.name })}</b> {(editing ?? reply)!.body.slice(0, 80)}</span>
              <button type="button" className="mg-ib" aria-label={t("msg.cancel")} onClick={() => { setReply(null); if (editing) { setEditing(null); setText(""); } }}><Svg d={ICON.x} size={16} /></button>
            </div>
          )}
          {err && <p className={`mg-error ${err === "msg.reported" ? "ok" : ""}`} role="alert">{t(err)}</p>}
          <p className="mg-hint">{t("msg.noBank")}</p>
          {pending.length > 0 && (
            <ul className="mg-chips" aria-label={t("msg.pendingFiles")}>
              {pending.map((p) => (
                <li key={p.key} className={`mg-chip ${p.state}`} data-chip={p.state}>
                  {p.url ? <img src={p.url} alt="" /> : <span className="mg-chip-ic" aria-hidden>{p.type.startsWith("audio/") ? "🎙" : p.type.startsWith("video/") ? "🎬" : "📄"}</span>}
                  <span className="mg-chip-name" title={p.file.name}>{p.seconds ? `${t("msg.voiceNote")} ${Math.floor(p.seconds / 60)}:${String(p.seconds % 60).padStart(2, "0")}` : p.file.name}</span>
                  {p.state === "uploading" && <span className="mg-spin" role="status" aria-label={t("msg.uploading")} />}
                  {p.state === "done" && <span className="mg-chip-ok" aria-label={t("msg.uploaded")}>✓</span>}
                  {p.state === "failed" && <span className="mg-chip-bad" aria-label={t("msg.err.upload")}>!</span>}
                  <button type="button" className="mg-chip-x" disabled={busy} aria-label={t("msg.removeFile", { name: p.file.name })} onClick={() => removeFile(p.key)}><Svg d={ICON.x} size={14} /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="mg-row-in">
            <input ref={fileRef} type="file" multiple hidden accept="image/*,application/pdf,audio/*,video/mp4,video/quicktime,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
            <button type="button" className="mg-ib mg-attach" disabled={busy || !!editing || pending.length >= MAX_FILES} aria-label={t("msg.attach")} onClick={() => fileRef.current?.click()}><Svg d={ICON.clip} /></button>
            <textarea className="input mg-input" rows={1} value={text} maxLength={MAX_BODY} placeholder={t("msg.type")} aria-label={t("msg.type")}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => { const fs = Array.from(e.clipboardData?.files ?? []); if (fs.length && !editing) { e.preventDefault(); addFiles(fs); } }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) { e.preventDefault(); send(); } }} />
            {!editing && (
              <button type="button" className={`mg-ib mg-mic ${rec ? "rec" : ""}`} disabled={busy || (!rec && pending.length >= MAX_FILES)} aria-label={rec ? t("msg.voiceStop") : t("msg.voice")} onClick={voice}>
                {rec ? <span className="mg-rec">{Math.floor(recSec / 60)}:{String(recSec % 60).padStart(2, "0")}</span> : <Svg d={ICON.mic} />}</button>
            )}
            {(text.trim() || pending.length > 0 || editing) && (
              <button type="button" className="mg-ib primary" disabled={busy || !!rec} aria-label={t("msg.send")} onClick={send}><Svg d={ICON.send} /></button>
            )}
          </div>
        </footer>
      ) : conv ? <footer className="mg-compose"><p className="faint">{t("msg.readOnly")}</p></footer> : null}
      {info && conv && proj && <ChatInfo conv={conv} msgs={list} me={me} project={proj} onClose={() => setInfo(false)} onChanged={() => { load(); onChange(); }} onLeft={() => { onChange(); router.push("/messages"); }} />}
    </div>
  );
}

function Attachment({ f }: { f: { id: string; name: string; type: string; size: number; seconds: number | null } }) {
  const src = `/_msg/${f.id}`;
  if (f.type.startsWith("image/")) return <a href={src} target="_blank" rel="noopener noreferrer" className="mg-img"><img src={src} alt={f.name} loading="lazy" /></a>;
  if (f.type.startsWith("audio/")) return <audio controls preload="none" src={src} className="mg-audio" />;
  if (f.type.startsWith("video/")) return <video controls preload="metadata" src={src} className="mg-video" />;
  return <a href={src} target="_blank" rel="noopener noreferrer" className="mg-doc">📄 <span>{f.name}</span><small>{Math.max(1, Math.round(f.size / 1024))} KB</small></a>;
}

// ---------- chat info: members, add people, mute, leave, files ----------
function ChatInfo({ conv, msgs, me, project, onClose, onChanged, onLeft }: {
  conv: Opened["conversation"]; msgs: Msg[]; me: string; project: MsgProject; onClose: () => void; onChanged: () => void; onLeft: () => void;
}) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [err, setErr] = useState<Key | null>(null);
  const inIt = conv.members.some((m) => m.id === me);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  async function mute(v: string) {
    const until = v === "off" ? null : new Date(Date.now() + ({ h1: 36e5, h8: 288e5, w1: 6048e5, always: 3153e8 } as Record<string, number>)[v]).toISOString();
    const r = await rpc(sb, "msg_mute", { p_conversation: conv.id, p_until: until }); setErr(r.error ? errKey(r.error) : "msg.saved"); onChanged();
  }
  async function add() {
    const r = await rpc(sb, "msg_add_people", { p_conversation: conv.id, p_people: pick });
    if (r.error) return setErr(errKey(r.error));
    setPick([]); setPeople(null); onChanged();
  }
  async function leave() {
    if (!confirm(t("msg.confirmLeave"))) return;
    const r = await rpc(sb, "msg_leave", { p_conversation: conv.id }); if (r.error) setErr(errKey(r.error)); else onLeft();
  }
  const files = msgs.flatMap((m) => m.files);
  return (
    <div className="mg-sheet-scrim" onClick={onClose}>
      <div className="mg-sheet" role="dialog" aria-modal="true" aria-label={t("msg.info")} onClick={(e) => e.stopPropagation()}>
        <div className="mg-sheet-top"><b>{t("msg.info")}</b><button type="button" className="mg-ib" aria-label={t("msg.close")} onClick={onClose}><Svg d={ICON.x} /></button></div>
        <h3>{t("msg.members")} ({conv.members.length})</h3>
        <ul className="mg-people">{conv.members.map((m) => <li key={m.id}>{m.name}{m.id === me ? ` · ${t("msg.you")}` : ""}</li>)}</ul>
        {conv.kind === "everyone" && <p className="faint">{t("msg.everyoneHelp")}</p>}
        {conv.kind === "group" && inIt && (
          people === null ? <button type="button" className="btn sm" onClick={async () => { const r = await rpc<Person[]>(sb, "msg_people", { p_project: project.id }); setPeople((r.data ?? []).filter((p) => !conv.members.some((m) => m.id === p.id))); }}>{t("msg.addPeople")}</button>
            : <div className="mg-pick">
                {people.length === 0 && <p className="faint">{t("msg.nobodyMore")}</p>}
                {people.map((p) => <label key={p.id}><input type="checkbox" checked={pick.includes(p.id)} onChange={(e) => setPick(e.target.checked ? [...pick, p.id] : pick.filter((x) => x !== p.id))} /> {p.name} <small className="faint">{t(`msg.kind.${p.kind}` as Key)}</small></label>)}
                {pick.length > 0 && <button type="button" className="btn primary sm" onClick={add}>{t("msg.addN", { n: pick.length })}</button>}
              </div>
        )}
        {conv.access === "member" && (
          <>
            <h3>{t("msg.mute")}</h3>
            <select className="input" defaultValue="" onChange={(e) => e.target.value && mute(e.target.value)} aria-label={t("msg.mute")}>
              <option value="" disabled>{t("msg.muteFor")}</option>
              <option value="h1">{t("msg.mute1h")}</option><option value="h8">{t("msg.mute8h")}</option><option value="w1">{t("msg.mute1w")}</option>
              <option value="always">{t("msg.muteAlways")}</option><option value="off">{t("msg.unmute")}</option>
            </select>
            <p className="faint">{t("msg.muteHelp")}</p>
          </>
        )}
        <h3>{t("msg.filesHere")} ({files.length})</h3>
        <ul className="mg-people">{files.slice(-50).reverse().map((f) => <li key={f.id}><a href={`/_msg/${f.id}`} target="_blank" rel="noopener noreferrer">{f.name}</a></li>)}</ul>
        {project.manager && <Link className="btn sm" href={`/messages/settings/${project.id}`}>{t("msg.settings.title")}</Link>}
        {conv.kind === "group" && inIt && <button type="button" className="btn sm danger" onClick={leave}>{t("msg.leave")}</button>}
        {err && <p className={`mg-error ${err === "msg.saved" ? "ok" : ""}`} role="alert">{t(err)}</p>}
      </div>
    </div>
  );
}

// ---------- new chat ----------
// Owner request 2026-12-08: "when I go to create a message, their name is there". With more than one project the list
// starts as everyone this person may message on ANY of their projects (msg_people per project, merged by person, so
// each name appears once), searchable by name. Each chat still belongs to one project (0029): with one shared project
// it is used; with several the person picks which job; with none the database rule stays and a note says so.
// The database checks every start again (msg_start); this only shapes the list.
type PickPerson = Person & { projects: string[] };
function NewChat({ projects, start }: { projects: MsgProject[]; start: string | null }) {
  const t = useT(); const router = useRouter();
  const [sb] = useState(supabaseBrowser);
  const [project, setProject] = useState(start && projects.some((p) => p.id === start) ? start : projects.length === 1 ? projects[0].id : "");
  const [people, setPeople] = useState<PickPerson[] | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<string[]>([]);
  const [job, setJob] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const projKey = projects.map((p) => p.id).join(",");
  useEffect(() => {
    let live = true;
    setPeople(null); setPick([]); setJob("");
    const ids = project ? [project] : projKey ? projKey.split(",") : [];
    (async () => {
      const merged = new Map<string, PickPerson>();
      for (let i = 0; i < ids.length; i += 6) {   // a few at a time
        const part = await Promise.all(ids.slice(i, i + 6).map((pid) => rpc<Person[]>(sb, "msg_people", { p_project: pid }).then((r) => [pid, r.data ?? []] as const)));
        for (const [pid, list] of part) for (const x of list) {
          const m = merged.get(x.id);
          if (m) m.projects.push(pid); else merged.set(x.id, { ...x, projects: [pid] });
        }
      }
      if (live) setPeople([...merged.values()].sort((a, b) => a.name.localeCompare(b.name)));
    })();
    return () => { live = false; };
  }, [sb, project, projKey]);
  const nameOfProject = (id: string) => projects.find((p) => p.id === id)?.name ?? "";
  // the projects every picked person is on (a chat lives in one project)
  const chosen = (people ?? []).filter((p) => pick.includes(p.id));
  const shared = project ? [project] : chosen.length ? chosen.reduce<string[]>((acc, p) => acc.filter((x) => p.projects.includes(x)), chosen[0].projects) : [];
  const target = project || (shared.length === 1 ? shared[0] : shared.includes(job) ? job : "");
  async function go(kind: "everyone" | "direct" | "group") {
    if (!target) return;
    setErr(null); setBusy(true);
    const r = kind === "everyone" ? await rpc<string>(sb, "msg_everyone", { p_project: target })
      : await rpc<string>(sb, "msg_start", { p_project: target, p_kind: kind, p_people: pick, p_title: kind === "group" ? name : null, p_topic: null });
    setBusy(false);
    if (r.error || !r.data) return setErr(errKey(r.error));
    router.push(convHref(r.data));
  }
  const groups: [Key, Person["kind"][]][] = [["msg.grpStaff", ["manager", "field"]], ["msg.grpClient", ["client", "architect"]], ["msg.grpSubs", ["sub"]]];
  const needle = q.trim().toLowerCase();
  const shown = (people ?? []).filter((p) => !needle || p.name.toLowerCase().includes(needle) || pick.includes(p.id));
  return (
    <div className="mg-chat">
      <header className="mg-chat-head">
        <Link href="/messages" className="mg-ib mg-back" aria-label={t("msg.back")}><Svg d={ICON.back} /></Link>
        <div className="mg-chat-title"><b>{t("msg.new")}</b></div>
      </header>
      <div className="mg-new">
        {projects.length === 0 && <p className="faint">{t("msg.noProjects")}</p>}
        {projects.length > 1 && (
          <label className="mg-field"><span>{t("msg.project")}</span>
            <select className="input" value={project} onChange={(e) => setProject(e.target.value)} data-new-project>
              <option value="">{t("msg.allProjects")}</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.staff ? "" : ` · ${p.companyName}`}</option>)}
            </select>
          </label>
        )}
        {project && <button type="button" className="mg-everyone" disabled={busy} onClick={() => go("everyone")}>
          <span className="mg-av k-everyone" aria-hidden>#</span><span><b>{t("msg.everyoneOn", { project: nameOfProject(project) })}</b><small>{t("msg.everyoneHelp")}</small></span></button>}
        {projects.length > 0 && people === null && <p className="faint">{t("msg.loading")}</p>}
        {people && people.length > 0 && (
          <label className="mg-search"><Svg d={ICON.search} size={16} /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("msg.findPerson")} aria-label={t("msg.findPerson")} /></label>
        )}
        {people && groups.map(([g, kinds]) => {
          const list = shown.filter((p) => kinds.includes(p.kind));
          return list.length ? (
            <div key={g} className="mg-pick">
              <h3>{t(g)}</h3>
              {list.map((p) => (
                <label key={p.id} data-person={p.id}><input type="checkbox" checked={pick.includes(p.id)} onChange={(e) => { setErr(null); setPick(e.target.checked ? [...pick, p.id] : pick.filter((x) => x !== p.id)); }} />
                  <span>{p.name}</span><small className="faint">{t(`msg.kind.${p.kind}` as Key)}{!project && projects.length > 1 ? ` · ${p.projects.slice(0, 2).map(nameOfProject).join(", ")}${p.projects.length > 2 ? ` +${p.projects.length - 2}` : ""}` : ""}</small></label>
              ))}
            </div>
          ) : null;
        })}
        {people && people.length === 0 && <p className="faint">{project ? t("msg.nobody") : t("msg.nobodyAll")}</p>}
        {people && people.length > 0 && shown.length === 0 && <p className="faint">{t("msg.noMatch")}</p>}
        {people && <p className="faint">{t("msg.mixHelp")}</p>}
        {!project && pick.length > 0 && shared.length === 0 && <p className="mg-error" role="alert">{t("msg.noSharedJob")}</p>}
        {!project && shared.length > 1 && (
          <label className="mg-field"><span>{t("msg.whichJob")}</span>
            <select className="input" value={job} onChange={(e) => setJob(e.target.value)} data-which-job>
              <option value="">{t("msg.chooseProject")}</option>
              {shared.map((id) => <option key={id} value={id}>{nameOfProject(id)}</option>)}
            </select>
          </label>
        )}
        {pick.length === 1 && <button type="button" className="btn primary block" disabled={busy || !target} onClick={() => go("direct")}>{t("msg.startDirect")}</button>}
        {pick.length > 1 && (
          <div className="stack">
            <label className="mg-field"><span>{t("msg.groupName")}</span><input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t("msg.groupNameHint")} /></label>
            <button type="button" className="btn primary block" disabled={busy || !name.trim() || !target} onClick={() => go("group")}>{t("msg.startGroup", { n: pick.length + 1 })}</button>
          </div>
        )}
        {err && <p className="mg-error" role="alert">{t(err)}</p>}
      </div>
    </div>
  );
}
