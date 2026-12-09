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
  EDIT_MINUTES, MAX_BODY, MAX_FILE, clientKey, convHref, errKey, fileType, linkHref, looksLikeC3, mentionsIn, missingFn, rpc, uploadFile,
  type ConvRow, type Msg, type MsgCompany, type MsgProject, type Opened, type PendingStaff, type Person, type SubPick,
} from "@/lib/messages";
import { inviteGuest } from "@/app/actions";
import PushCard from "./PushCard";
import Select from "@/components/Select";
import Translated from "@/components/Translated";

type Props = { projects: MsgProject[]; company?: MsgCompany | null; me: string; current: string | null; view: "list" | "chat" | "new"; noticeSeen: boolean; preview: "on" | "off"; startProject?: string | null };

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

export default function Messages({ projects, company = null, me, current, view, noticeSeen, preview, startProject = null }: Props) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const [notice, setNotice] = useState(!noticeSeen);
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  // the companies whose chats this person reads: their projects' companies, plus their own company (company chats, 0040)
  const companies = useMemo(() => [...new Set([...(company ? [company.id] : []), ...projects.map((p) => p.company)])], [projects, company]);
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
        <ConvList convs={convs} byId={byId} current={current} projects={projects} company={company} preview={preview} />
      </aside>
      <section className="mg-main">
        {view === "chat" && current ? <Chat key={current} id={current} me={me} byId={byId} company={company} onChange={loadList} />
          : view === "new" ? <NewChat projects={projects} company={company} start={startProject} />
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
function ConvList({ convs, byId, current, projects, company, preview }: { convs: ConvRow[] | null; byId: Map<string, MsgProject>; current: string | null; projects: MsgProject[]; company: MsgCompany | null; preview: "on" | "off" }) {
  const t = useT(); const lang = useLang();
  const [q, setQ] = useState(""); const [proj, setProj] = useState(""); const [menu, setMenu] = useState(false);
  const managerOf = projects.filter((p) => p.manager);
  const hasCompany = (convs ?? []).some((c) => c.project == null);
  const rows = (convs ?? []).filter((c) => (!proj || (proj === COMPANY ? c.project == null : c.project === proj)) && (!q || [title(c, byId, t), c.last?.text ?? "", c.last?.name ?? ""].join(" ").toLowerCase().includes(q.toLowerCase())))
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
          {(managerOf.length > 0 || company?.manager) && (
            <div className="mg-links">
              <Link href="/messages/oversight" className="btn sm">{t("msg.oversight.title")}</Link>
              {managerOf.length === 0 ? null : managerOf.length === 1 ? <Link href={`/messages/settings/${managerOf[0].id}`} className="btn sm">{t("msg.settings.title")}</Link>
                : <Link href="/messages/settings" className="btn sm">{t("msg.settings.title")}</Link>}
            </div>
          )}
        </div>
      )}
      <div className="mg-filters">
        <label className="mg-search"><Svg d={ICON.search} size={16} /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("msg.search")} aria-label={t("msg.search")} /></label>
        {(projects.length > 1 || (hasCompany && projects.length > 0)) && (
          <Select value={proj} onChange={setProj} aria-label={t("msg.filterProject")}
            options={[{ value: "", label: t("msg.allProjects") }, ...(hasCompany ? [{ value: COMPANY, label: t("msg.companyChats") }] : []),
              ...projects.map((p) => ({ value: p.id, label: p.name }))]} />
        )}
      </div>
      {convs === null ? <p className="faint mg-pad">{t("msg.loading")}</p>
        : rows.length === 0 ? (
          <div className="mg-pad mg-none">
            <p>{t("msg.noneYet")}</p>
            {(projects.length > 0 || company) && <Link className="btn primary" href="/messages/new">{t("msg.new")}</Link>}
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
                      <span className="mg-proj">{c.project ? byId.get(c.project)?.name : t("msg.companyChat")}</span>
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
function title(c: { kind: string; title: string | null; project: string | null; others?: string[] | null }, byId: Map<string, MsgProject>, t: ReturnType<typeof useT>) {
  if (c.kind === "everyone") return t("msg.everyoneOn", { project: (c.project && byId.get(c.project)?.name) || "" });
  if (c.title) return c.title;
  return (c.others ?? []).join(", ") || t("msg.justYou");
}
const avatar = (c: ConvRow, byId: Map<string, MsgProject>) => {
  const s = c.kind === "everyone" ? (c.project && byId.get(c.project)?.name) || "#" : c.title ?? (c.others ?? [])[0] ?? "?";
  return s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "#";
};
function when(lang: "en" | "es", at: string) {
  const d = new Date(at), now = new Date();
  return d.toDateString() === now.toDateString() ? fmtTimeOf(lang, d) : fmtDate(lang, d, { month: "short", day: "numeric" });
}

// ---------- one chat ----------
function Chat({ id, me, byId, company, onChange }: { id: string; me: string; byId: Map<string, MsgProject>; company: MsgCompany | null; onChange: () => void }) {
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
  // a company chat (0040) has no project: the office of the company manages it
  const companyChat = !!data && data.conversation.project == null;
  const manager = companyChat ? !!company?.manager && company.id === data?.conversation.company : !!proj?.manager;
  const filesCompany = data?.conversation.company ?? proj?.company;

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
      if (m.files.length && filesCompany) await sb.storage.from("message-files").remove(m.files.map((f) => `${filesCompany}/${id}/${f.id}`));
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
          <small>{companyChat ? t("msg.companyChat") : proj?.name}{conv && conv.kind !== "direct" ? ` · ${t("msg.peopleN", { n: members.length })}` : ""}</small>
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
                  {m.body && (m.kind === "system" ? <p className="mg-text">{m.body}</p> : <Translated path={"msg/" + m.id} field="body" text={m.body} mine={m.mine} as="p" className="mg-text" />)}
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
      {info && conv && (proj || companyChat) && <ChatInfo conv={conv} msgs={list} me={me} project={proj ?? null} manager={manager} onClose={() => setInfo(false)} onChanged={() => { load(); onChange(); }} onLeft={() => { onChange(); router.push("/messages"); }} />}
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
function ChatInfo({ conv, msgs, me, project, manager, onClose, onChanged, onLeft }: {
  conv: Opened["conversation"]; msgs: Msg[]; me: string; project: MsgProject | null; manager: boolean; onClose: () => void; onChanged: () => void; onLeft: () => void;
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
          people === null ? <button type="button" className="btn sm" onClick={async () => {
            // a company chat adds from our team only (0040); a job chat from the people on the job
            const r = project ? await rpc<Person[]>(sb, "msg_people", { p_project: project.id }) : await rpc<Person[]>(sb, "msg_people_company", { p_company: conv.company });
            setPeople((r.data ?? []).filter((p) => !conv.members.some((m) => m.id === p.id))); }}>{t("msg.addPeople")}</button>
            : <div className="mg-pick">
                {people.length === 0 && <p className="faint">{t("msg.nobodyMore")}</p>}
                {people.map((p) => <label key={p.id}><input type="checkbox" checked={pick.includes(p.id)} onChange={(e) => setPick(e.target.checked ? [...pick, p.id] : pick.filter((x) => x !== p.id))} /> {p.name} <small className="faint">{t(`msg.kind.${p.kind}` as Key)}</small></label>)}
                {pick.length > 0 && <button type="button" className="btn primary sm" onClick={add}>{t("msg.addN", { n: pick.length })}</button>}
              </div>
        )}
        {conv.access === "member" && (
          <>
            <h3>{t("msg.mute")}</h3>
            <Select defaultValue="" onChange={(v) => v && mute(v)} aria-label={t("msg.mute")} placeholder={t("msg.muteFor")}
              options={[{ value: "h1", label: t("msg.mute1h") }, { value: "h8", label: t("msg.mute8h") }, { value: "w1", label: t("msg.mute1w") },
                { value: "always", label: t("msg.muteAlways") }, { value: "off", label: t("msg.unmute") }]} />
            <p className="faint">{t("msg.muteHelp")}</p>
          </>
        )}
        <h3>{t("msg.filesHere")} ({files.length})</h3>
        <ul className="mg-people">{files.slice(-50).reverse().map((f) => <li key={f.id}><a href={`/_msg/${f.id}`} target="_blank" rel="noopener noreferrer">{f.name}</a></li>)}</ul>
        {project?.manager && manager && <Link className="btn sm" href={`/messages/settings/${project.id}`}>{t("msg.settings.title")}</Link>}
        {conv.kind === "group" && inIt && <button type="button" className="btn sm danger" onClick={leave}>{t("msg.leave")}</button>}
        {err && <p className={`mg-error ${err === "msg.saved" ? "ok" : ""}`} role="alert">{t(err)}</p>}
      </div>
    </div>
  );
}

// ---------- new chat ----------
// Owner request 2026-12-08: "when I go to create a message, their name is there". With more than one project the list
// starts as everyone this person may message on ANY of their projects (msg_people per project, merged by person, so
// each name appears once), searchable by name. A job chat belongs to one project (0029): with one shared project it is
// used; with several the person picks which job.
// 0040 (owner OK 2026-12-09): our own staff also appear when they share no job with me (msg_people_company), and a chat
// with only our team can be a company chat ("Not about a job"). Clients, subs and architects are never in one. For the
// office (owner/admin/office) the list also shows staff invites not accepted yet and every subcontractor in the Hub's
// list that has no one in the app yet, greyed, with an Invite button (it makes the invite link; nothing is sent).
// The database checks every start again (msg_start); every list here comes from a function that checks who is asking.
const COMPANY = "__company";
type PickPerson = Person & { projects: string[]; team?: boolean };
function NewChat({ projects, company, start }: { projects: MsgProject[]; company: MsgCompany | null; start: string | null }) {
  const t = useT(); const router = useRouter(); const lang = useLang();
  const [sb] = useState(supabaseBrowser);
  const [project, setProject] = useState(start && projects.some((p) => p.id === start) ? start : projects.length === 1 && !company ? projects[0].id : "");
  const [people, setPeople] = useState<PickPerson[] | null>(null);
  // our team for company chats: null while loading, false if the database doesn't have 0040 yet (feature hidden)
  const [team, setTeam] = useState<Person[] | null | false>(company ? null : false);
  const [subs, setSubs] = useState<SubPick[] | null>(null);
  const [invited, setInvited] = useState<PendingStaff[] | null>(null);
  const [inviting, setInviting] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<string[]>([]);
  const [job, setJob] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const projKey = projects.map((p) => p.id).join(",");
  const manager = !!company?.manager;
  useEffect(() => {
    if (!company) return;
    let live = true;
    rpc<Person[]>(sb, "msg_people_company", { p_company: company.id }).then((r) => { if (live) setTeam(r.error ? false : r.data ?? []); });
    return () => { live = false; };
  }, [sb, company]);
  const loadOffice = useCallback(async () => {
    if (!company?.manager) return;
    const [s, i] = await Promise.all([
      rpc<SubPick[]>(sb, "msg_subs", { p_company: company.id }),
      rpc<PendingStaff[]>(sb, "msg_pending_invites", { p_company: company.id }),
    ]);
    setSubs(s.error ? (missingFn(s.error) ? null : []) : s.data ?? []);
    setInvited(i.error ? null : i.data ?? []);
  }, [sb, company]);
  useEffect(() => { loadOffice(); }, [loadOffice]);
  useEffect(() => {
    let live = true;
    setPeople(null); setPick([]); setJob("");
    if (team === null) return;   // wait for our team (company chats) before building the list
    const ids = project === COMPANY ? [] : project ? [project] : projKey ? projKey.split(",") : [];
    (async () => {
      const merged = new Map<string, PickPerson>();
      for (let i = 0; i < ids.length; i += 6) {   // a few at a time
        const part = await Promise.all(ids.slice(i, i + 6).map((pid) => rpc<Person[]>(sb, "msg_people", { p_project: pid }).then((r) => [pid, r.data ?? []] as const)));
        for (const [pid, list] of part) for (const x of list) {
          const m = merged.get(x.id);
          if (m) m.projects.push(pid); else merged.set(x.id, { ...x, projects: [pid] });
        }
      }
      // our team, whether or not they share a job with me (not when one job is picked: that list is the job's people)
      if (team && (project === "" || project === COMPANY)) for (const x of team) {
        const m = merged.get(x.id);
        if (m) m.team = true; else merged.set(x.id, { ...x, projects: [], team: true });
      }
      if (live) setPeople([...merged.values()].sort((a, b) => a.name.localeCompare(b.name)));
    })();
    return () => { live = false; };
  }, [sb, project, projKey, team]);
  const nameOfProject = (id: string) => projects.find((p) => p.id === id)?.name ?? "";
  const isCo = project === COMPANY;
  // the projects every picked person is on (a job chat lives in one project); a chat of only our team may be a company chat
  const chosen = (people ?? []).filter((p) => pick.includes(p.id));
  const shared = project && !isCo ? [project] : chosen.length ? chosen.reduce<string[]>((acc, p) => acc.filter((x) => p.projects.includes(x)), chosen[0].projects) : [];
  const canCompany = !!company && !!team && chosen.length > 0 && chosen.every((p) => p.team);
  const jobNow = job || (shared.length === 1 ? shared[0] : "");
  const target: { project: string | null } | null = isCo ? { project: null }
    : project ? { project }
    : jobNow === COMPANY && canCompany ? { project: null }
    : jobNow && shared.includes(jobNow) ? { project: jobNow }
    : shared.length === 0 && canCompany ? { project: null } : null;
  const showWhich = !project && chosen.length > 0 && (shared.length > 1 || (canCompany && shared.length >= 1));
  async function go(kind: "everyone" | "direct" | "group") {
    if (kind === "everyone" ? !project || isCo : !target) return;
    setErr(null); setBusy(true);
    const r = kind === "everyone" ? await rpc<string>(sb, "msg_everyone", { p_project: project })
      : target!.project ? await rpc<string>(sb, "msg_start", { p_project: target!.project, p_kind: kind, p_people: pick, p_title: kind === "group" ? name : null, p_topic: null })
      : await rpc<string>(sb, "msg_start", { p_project: null, p_kind: kind, p_people: pick, p_title: kind === "group" ? name : null, p_topic: null, p_company: company!.id });
    setBusy(false);
    if (r.error || !r.data) return setErr(errKey(r.error));
    router.push(convHref(r.data));
  }
  const groups: [Key, Person["kind"][]][] = [["msg.grpStaff", ["manager", "field"]], ["msg.grpClient", ["client", "architect"]], ["msg.grpSubs", ["sub"]]];
  const needle = q.trim().toLowerCase();
  const shown = (people ?? []).filter((p) => !needle || p.name.toLowerCase().includes(needle) || pick.includes(p.id));
  // the office's extra lists (not when one job is picked for invites of staff; subs of that job only)
  const subsShown = (subs ?? []).filter((s) => s.status !== "active" && !isCo && (!project || s.projects.some((p) => p.id === project))
    && (!needle || `${s.name} ${s.trade ?? ""} ${s.contact ?? ""}`.toLowerCase().includes(needle)));
  const invitedShown = project && !isCo ? [] : (invited ?? []).filter((i) => !needle || `${i.name ?? ""} ${i.email}`.toLowerCase().includes(needle));
  const officeProjects = projects.filter((p) => p.manager && p.company === company?.id);
  const projectOptions = [{ value: "", label: t("msg.allProjects") }, ...(team ? [{ value: COMPANY, label: t("msg.companyOnly") }] : []),
    ...projects.map((p) => ({ value: p.id, label: p.name + (p.staff ? "" : ` · ${p.companyName}`) }))];
  return (
    <div className="mg-chat">
      <header className="mg-chat-head">
        <Link href="/messages" className="mg-ib mg-back" aria-label={t("msg.back")}><Svg d={ICON.back} /></Link>
        <div className="mg-chat-title"><b>{t("msg.new")}</b></div>
      </header>
      <div className="mg-new">
        {projects.length === 0 && !company && <p className="faint">{t("msg.noProjects")}</p>}
        {(projects.length > 1 || (projects.length > 0 && !!team)) && (
          <label className="mg-field" data-new-project><span>{t("msg.project")}</span>
            <Select value={project} onChange={setProject} aria-label={t("msg.project")} options={projectOptions} />
          </label>
        )}
        {project && !isCo && <button type="button" className="mg-everyone" disabled={busy} onClick={() => go("everyone")}>
          <span className="mg-av k-everyone" aria-hidden>#</span><span><b>{t("msg.everyoneOn", { project: nameOfProject(project) })}</b><small>{t("msg.everyoneHelp")}</small></span></button>}
        {isCo && <p className="faint" data-company-help>{t("msg.companyHelp")}</p>}
        {(projects.length > 0 || company) && people === null && <p className="faint">{t("msg.loading")}</p>}
        {((people && people.length > 0) || subsShown.length > 0 || invitedShown.length > 0) && (
          <label className="mg-search"><Svg d={ICON.search} size={16} /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("msg.findPerson")} aria-label={t("msg.findPerson")} /></label>
        )}
        {people && groups.map(([g, kinds]) => {
          const list = shown.filter((p) => kinds.includes(p.kind));
          return list.length ? (
            <div key={g} className="mg-pick">
              <h3>{t(g)}</h3>
              {list.map((p) => (
                <label key={p.id} data-person={p.id}><input type="checkbox" checked={pick.includes(p.id)} onChange={(e) => { setErr(null); setPick(e.target.checked ? [...pick, p.id] : pick.filter((x) => x !== p.id)); }} />
                  <span>{p.name}</span><small className="faint">{t(`msg.kind.${p.kind}` as Key)}{!project && (projects.length > 1 || p.team) && p.projects.length ? ` · ${p.projects.slice(0, 2).map(nameOfProject).join(", ")}${p.projects.length > 2 ? ` +${p.projects.length - 2}` : ""}` : ""}</small></label>
              ))}
            </div>
          ) : null;
        })}
        {invitedShown.length > 0 && (
          <div className="mg-pick" data-invited>
            <h3>{t("msg.invitedTitle")}</h3>
            {invitedShown.map((i) => (
              <div key={i.id} className="mg-ghost" aria-disabled="true"><span><b>{i.name || i.email}</b>
                <small>{t(`off.role.${i.role}` as Key)} · {t("msg.inviteSent", { date: fmtDate(lang, i.expires, { month: "short", day: "numeric" }) })}</small></span></div>
            ))}
          </div>
        )}
        {manager && subsShown.length > 0 && (
          <div className="mg-pick" data-subs>
            <h3>{t("msg.subsTitle")}</h3>
            <p className="faint" style={{ margin: 0 }}>{t("msg.subsHelp")}</p>
            {subsShown.map((s) => (
              <div key={s.id} data-sub={s.id}>
                <div className="mg-ghost"><span><b>{s.name}</b>
                  <small>{[s.trade, s.status === "pending" && s.expires ? t("msg.inviteSent", { date: fmtDate(lang, s.expires, { month: "short", day: "numeric" }) }) : t("msg.notInvited")].filter(Boolean).join(" · ")}</small></span>
                  {s.status === "none" && <button type="button" className="btn sm" aria-expanded={inviting === s.id} onClick={() => setInviting(inviting === s.id ? null : s.id)}>{t("msg.invite")}</button>}
                </div>
                {inviting === s.id && <SubInvite sub={s} projects={officeProjects} onDone={loadOffice} onClose={() => setInviting(null)} />}
              </div>
            ))}
          </div>
        )}
        {people && people.length === 0 && subsShown.length === 0 && <p className="faint">{project && !isCo ? t("msg.nobody") : t("msg.nobodyAll")}</p>}
        {people && people.length > 0 && shown.length === 0 && subsShown.length === 0 && <p className="faint">{t("msg.noMatch")}</p>}
        {people && company && <p className="faint" data-accept-hint>{t("msg.acceptHint")}</p>}
        {people && !isCo && <p className="faint">{t("msg.mixHelp")}</p>}
        {!project && pick.length > 0 && shared.length === 0 && !canCompany && <p className="mg-error" role="alert">{t("msg.noSharedJob")}</p>}
        {showWhich && (
          <label className="mg-field" data-which-job><span>{t("msg.whichJob")}</span>
            <Select value={jobNow} onChange={setJob} aria-label={t("msg.whichJob")}
              options={[...(shared.length > 1 || !jobNow ? [{ value: "", label: t("msg.chooseProject") }] : []), ...(canCompany ? [{ value: COMPANY, label: t("msg.notAboutJob") }] : []),
                ...shared.map((id) => ({ value: id, label: nameOfProject(id) }))]} />
          </label>
        )}
        {!isCo && pick.length > 0 && target && target.project === null && <p className="faint" data-company-chat>{t("msg.companyHelp")}</p>}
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

// Invite one subcontractor (owner/admin/office): their company, an email from their card (editable), the contact's name,
// and the jobs (their open jobs by default). Each job gets its own guest invite (create_invitation, role sub, through the
// same server action as Project → People), so they can only see that job. The links are shown to copy and send:
// nothing is emailed or texted by the app.
function SubInvite({ sub, projects, onDone, onClose }: { sub: SubPick; projects: MsgProject[]; onDone: () => void; onClose: () => void }) {
  const t = useT();
  const [org, setOrg] = useState(sub.name);
  const [email, setEmail] = useState(sub.emails[0] ?? "");
  const [who, setWho] = useState(sub.contact ?? "");
  const [jobs, setJobs] = useState<string[]>(sub.projects.map((p) => p.id).filter((id) => projects.some((p) => p.id === id)));
  const [links, setLinks] = useState<{ project: string; link: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listId = `mg-sub-mails-${sub.id}`;
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !email.trim() || !org.trim() || !jobs.length) return;
    setBusy(true); setError(null);
    const out: { project: string; link: string }[] = [];
    for (const id of jobs) {
      const r = await inviteGuest(id, email.trim(), "sub", org.trim(), who.trim());
      if (!r.ok) { setError(r.error); break; }
      out.push({ project: projects.find((p) => p.id === id)?.name ?? "", link: r.data });
    }
    setBusy(false); setLinks(out);
    if (out.length) onDone();
  }
  const copy = (s: string) => { try { navigator.clipboard?.writeText(s); } catch { /* not allowed */ } };
  return (
    <form className="mg-invite" onSubmit={send} data-sub-invite={sub.id}>
      {links.length === 0 ? <>
        <label className="mg-field"><span>{t("msg.inv.company")}</span><input className="input" required maxLength={120} value={org} onChange={(e) => setOrg(e.target.value)} /></label>
        <label className="mg-field"><span>{t("msg.inv.email")}</span>
          <input className="input" type="email" required maxLength={254} list={listId} value={email} onChange={(e) => setEmail(e.target.value)} />
          <datalist id={listId}>{sub.emails.map((m) => <option key={m} value={m} />)}</datalist></label>
        <label className="mg-field"><span>{t("msg.inv.name")}</span><input className="input" maxLength={120} value={who} onChange={(e) => setWho(e.target.value)} placeholder={t("msg.inv.nameHint")} /></label>
        <div className="mg-field"><span>{t("msg.inv.jobs")}</span>
          <div className="mg-jobs">
            {projects.length === 0 && <p className="faint">{t("msg.inv.noJobs")}</p>}
            {projects.map((p) => (
              <label key={p.id}><input type="checkbox" checked={jobs.includes(p.id)} onChange={(e) => setJobs(e.target.checked ? [...jobs, p.id] : jobs.filter((x) => x !== p.id))} /> {p.name}</label>
            ))}
          </div>
        </div>
        <p className="faint" style={{ margin: 0 }}>{t("msg.inv.help")}</p>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn primary sm" disabled={busy || !email.trim() || !org.trim() || !jobs.length}>{busy ? t("msg.inv.creating") : t("msg.invite")}</button>
          <button type="button" className="btn sm ghost" onClick={onClose}>{t("msg.cancel")}</button>
        </div>
      </> : (
        <div className="mg-links-out" role="status">
          <p style={{ margin: 0 }}>{t("msg.inv.done")}</p>
          {links.map((l) => (
            <div key={l.link} className="stack" style={{ gap: 4 }}>
              <small className="faint">{l.project}</small>
              <div className="row"><input className="input" readOnly value={l.link} onFocus={(e) => e.target.select()} aria-label={t("msg.inv.linkFor", { project: l.project })} />
                <button type="button" className="btn sm" onClick={() => copy(l.link)}>{t("off.tm.copy")}</button></div>
            </div>
          ))}
          <div><button type="button" className="btn sm ghost" onClick={onClose}>{t("msg.close")}</button></div>
        </div>
      )}
      {error && <p className="mg-error" role="alert">{error}</p>}
    </form>
  );
}
