"use client";
// Oversight & export (0029; owner, admin AND office — owner answer 2026-12-09 #2): every chat on a project (opening one
// you're not in is logged, and the people in it were told when they first opened Messages), the access log, reports
// waiting, and the export for a dispute: a ZIP with the record (JSON + CSV, with earlier versions, removals and the
// hash chain) and the files, plus a printable page (Print → Save as PDF). The database logs every export.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import JSZip from "jszip";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useLang, useT } from "@/components/I18n";
import { fmtDate, fmtTimeOf, type Key } from "@/lib/i18n";
import { convHref, errKey, missingFn, rpc, type ConvRow, type MsgCompany, type MsgProject } from "@/lib/messages";
import Select from "@/components/Select";

type Log = { at: string; action: "open" | "export" | "redact"; by: string; conversation: string | null; title: string | null };
type Report = { id: string; at: string; reason: string; message: string; conversation: string; by: string; author: string };
type ExMsg = { id: string; at: string; by: string; kind: string; text: string; files: { id: string; name: string; type: string; size: number; removed: boolean }[];
  editedAt: string | null; deletedAt: string | null; removedAt: string | null; removedBy: string | null; removedWhy: string | null;
  earlier: { action: string; text: string | null; at: string }[]; prevHash: string | null; hash: string };
type Export = { project: { id: string; name: string; address: string | null }; exportedAt: string; exportedBy: string;
  conversations: { id: string; kind: string; title: string | null; createdAt: string; members: { name: string }[]; reads: { name: string; readUpTo: string }[]; messages: ExMsg[] }[] };

const csvCell = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };

// "Company chats" (0040): the company's chats that aren't about a job, for owner/admin/office (value COMPANY).
const COMPANY = "__company";
export default function Oversight({ projects, company = null }: { projects: MsgProject[]; company?: MsgCompany | null }) {
  const t = useT(); const lang = useLang();
  const [sb] = useState(supabaseBrowser);
  const [pid, setPid] = useState(projects.length === 1 && !company ? projects[0].id : "");
  // the company option only once the database has 0040 (before that it isn't offered)
  const [companyOk, setCompanyOk] = useState(false);
  useEffect(() => {
    if (!company) return;
    rpc(sb, "msg_oversight_company", { p_company: company.id }).then((r) => setCompanyOk(!missingFn(r.error)));
  }, [sb, company]);
  const co = pid === COMPANY && company ? company : null;
  // the chosen place: a project, or the company's own chats (shown with the company's name)
  const p: (MsgProject & { co?: true }) | undefined = useMemo(() => co
    ? { id: COMPANY, name: `${t("msg.companyChats")} · ${co.name}`, company: co.id, companyName: co.name, hubRef: null, manager: true, staff: true, co: true as const }
    : projects.find((x) => x.id === pid), [co, projects, pid, t]);
  const [convs, setConvs] = useState<ConvRow[] | null>(null);
  const [data, setData] = useState<{ log: Log[]; reports: Report[] } | null>(null);
  const [record, setRecord] = useState<Export | null>(null);
  const [msg, setMsg] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!p) return;
    const [c, o] = await Promise.all([
      rpc<ConvRow[]>(sb, "msg_conversations", { p_company: p.company, p_project: p.co ? null : p.id, p_all: true }),
      p.co ? rpc<{ log: Log[]; reports: Report[] }>(sb, "msg_oversight_company", { p_company: p.company })
        : rpc<{ log: Log[]; reports: Report[] }>(sb, "msg_oversight", { p_project: p.id }),
    ]);
    setConvs((c.data ?? []).filter((x) => (p.co ? x.project == null : true))); setData(o.data);
    if (o.error) setMsg(errKey(o.error));
  }, [sb, p]);
  useEffect(() => { setConvs(null); setData(null); setRecord(null); load(); }, [load]);

  async function exportZip(conv: string | null) {
    if (!p) return;
    setBusy(true); setMsg(null);
    try {
      const r = p.co ? await rpc<Export>(sb, "msg_export_company", { p_company: p.company, p_conversation: conv })
        : await rpc<Export>(sb, "msg_export", { p_project: p.id, p_conversation: conv });
      if (r.error || !r.data) { setMsg(errKey(r.error)); return; }
      const ex = r.data; setRecord(ex);
      const zip = new JSZip();
      zip.file("record.json", JSON.stringify(ex, null, 2));
      const head = ["chat", "message_id", "sent_at", "by", "text", "files", "edited_at", "deleted_at", "removed_at", "removed_by", "removed_why", "earlier_versions", "prev_hash", "hash"];
      const lines = [head.join(",")];
      for (const c of ex.conversations) for (const m of c.messages) {
        lines.push([c.title ?? c.kind, m.id, m.at, m.by, m.text, m.files.map((f) => f.name + (f.removed ? " (removed)" : "")).join("; "), m.editedAt, m.deletedAt, m.removedAt, m.removedBy, m.removedWhy,
          m.earlier.map((e) => `${e.action} ${e.at}: ${e.text ?? "(erased)"}`).join(" | "), m.prevHash, m.hash].map(csvCell).join(","));
      }
      zip.file("messages.csv", "﻿" + lines.join("\r\n"));
      for (const c of ex.conversations) for (const m of c.messages) for (const f of m.files) {
        if (f.removed) continue;
        const res = await fetch(`/_msg/${f.id}`).catch(() => null);
        if (res?.ok) zip.file(`files/${f.id}-${f.name.replace(/[\\/:*?"<>|]/g, "_")}`, await res.blob());
      }
      const blob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = `messages-${p.name.replace(/[^\w-]+/g, "_").slice(0, 40)}-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      load();
    } finally { setBusy(false); }
  }
  async function keep(id: string) { const r = await rpc(sb, "msg_report_close", { p_report: id }); if (r.error) setMsg(errKey(r.error)); load(); }

  return (
    <div className="mg-page">
      <div className="mg-page-head noprint"><Link href="/messages" className="btn sm ghost">← {t("msg.title")}</Link><h1>{t("msg.oversight.title")}</h1></div>
      <p className="faint noprint">{t("msg.oversight.help")}</p>
      <label className="mg-field noprint"><span>{t("msg.project")}</span>
        <Select value={pid} onChange={setPid} aria-label={t("msg.project")}
          options={[{ value: "", label: t("msg.chooseProject") }, ...(company && companyOk ? [{ value: COMPANY, label: `${t("msg.companyChats")} · ${company.name}` }] : []),
            ...projects.map((x) => ({ value: x.id, label: x.name }))]} />
      </label>
      {p && (
        <div className="mg-over noprint">
          <section className="h-panel">
            <div className="row"><h2 className="grow">{t("msg.oversight.chats")}</h2>
              <button type="button" className="btn sm primary" disabled={busy} onClick={() => exportZip(null)}>{busy ? t("msg.oversight.exporting") : t("msg.oversight.exportAll")}</button></div>
            {convs === null ? <p className="faint">{t("msg.loading")}</p> : convs.length === 0 ? <p className="faint">{t("msg.noneYet")}</p> : (
              <ul className="mg-olist">{convs.map((c) => (
                <li key={c.id} data-conv={c.id}>
                  <Link href={convHref(c.id)}><b>{c.kind === "everyone" ? t("msg.everyoneOn", { project: p.name }) : c.title ?? (c.others ?? []).join(" ↔ ")}</b>
                    <small>{t(`msg.kindConv.${c.kind}` as Key)}{c.access === "oversight" ? ` · ${t("msg.oversight.notIn")}` : ""}{c.last ? ` · ${fmtDate(lang, c.last.at)}` : ""}</small></Link>
                  <button type="button" className="btn sm ghost" disabled={busy} onClick={() => exportZip(c.id)}>{t("msg.oversight.export")}</button>
                </li>))}</ul>
            )}
          </section>
          <section className="h-panel">
            <h2>{t("msg.oversight.reports")}</h2>
            {!data ? null : data.reports.length === 0 ? <p className="faint">{t("msg.oversight.noReports")}</p> : (
              <ul className="mg-olist">{data.reports.map((r) => (
                <li key={r.id}><span><b>{r.reason}</b><small>{t("msg.oversight.reportBy", { by: r.by, author: r.author })} · {fmtDate(lang, r.at)}</small></span>
                  <span className="row"><Link className="btn sm" href={convHref(r.conversation)}>{t("msg.oversight.open")}</Link><button type="button" className="btn sm ghost" onClick={() => keep(r.id)}>{t("msg.oversight.keep")}</button></span></li>))}</ul>
            )}
          </section>
          <section className="h-panel">
            <h2>{t("msg.oversight.log")}</h2>
            {!data ? null : data.log.length === 0 ? <p className="faint">{t("msg.oversight.noLog")}</p> : (
              <table className="mg-log"><thead><tr><th>{t("msg.oversight.when")}</th><th>{t("msg.oversight.who")}</th><th>{t("msg.oversight.what")}</th><th>{t("msg.oversight.chat")}</th></tr></thead>
                <tbody>{data.log.map((l, i) => <tr key={i}><td>{fmtDate(lang, l.at)} {fmtTimeOf(lang, l.at)}</td><td>{l.by}</td><td>{t(`msg.oversight.act.${l.action}` as Key)}</td><td>{l.title ?? (l.conversation ? "1:1" : p.co ? t("msg.companyChats") : t("msg.oversight.wholeProject"))}</td></tr>)}</tbody></table>
            )}
          </section>
        </div>
      )}
      {record && (
        <section className="mg-print">
          <div className="row noprint"><h2 className="grow">{t("msg.oversight.printable")}</h2><button type="button" className="btn sm" onClick={() => print()}>{t("msg.oversight.print")}</button></div>
          <h2>{record.project.name}</h2>
          <p className="faint">{t("msg.oversight.exportedBy", { by: record.exportedBy, at: `${fmtDate(lang, record.exportedAt)} ${fmtTimeOf(lang, record.exportedAt)}` })}</p>
          {record.conversations.map((c) => (
            <div key={c.id} className="mg-print-conv">
              <h3>{c.kind === "everyone" ? t("msg.everyoneOn", { project: record.project.name }) : c.title ?? c.members.map((m) => m.name).join(" ↔ ")}</h3>
              {c.messages.map((m) => (
                <div key={m.id} className="mg-print-msg">
                  <div><b>{m.by}</b> · {fmtDate(lang, m.at)} {fmtTimeOf(lang, m.at)}{m.editedAt ? ` · ${t("msg.edited")}` : ""}{m.deletedAt ? ` · ${t("msg.earlierDeleted")}` : ""}</div>
                  {m.removedAt ? <p className="faint">{t("msg.oversight.removedLine", { by: m.removedBy ?? "", why: m.removedWhy ?? "" })}</p> : <p className="mg-text">{m.text}</p>}
                  {m.earlier.filter((e) => e.text).map((e, i) => <p key={i} className="faint">{e.action}: {e.text}</p>)}
                  {m.files.length > 0 && <p className="faint">{m.files.map((f) => f.name).join(", ")}</p>}
                  <code className="mg-hash">{m.hash}</code>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}
      {msg && <p className="mg-error" role="alert">{t(msg)}</p>}
    </div>
  );
}
