"use client";
// Project chat settings (0029; owner/admin/office): the three switches, all off by default. The database refuses
// anyone else (msg_settings_save).
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useT } from "@/components/I18n";
import { errKey, rpc, type MsgProject, type Settings } from "@/lib/messages";
import type { Key } from "@/lib/i18n";

export default function ChatSettings({ projects, project }: { projects: MsgProject[]; project: string | null }) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const p = projects.find((x) => x.id === project) ?? null;
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<Key | null>(null);
  useEffect(() => { if (p) rpc<Settings>(sb, "msg_settings", { p_project: p.id }).then((r) => setS(r.data)); }, [sb, p]);
  async function save(next: Settings) {
    if (!p) return;
    const prev = s; setS(next); setMsg(null);
    const r = await rpc(sb, "msg_settings_save", { p_project: p.id, p_guest_to_guest: next.guestToGuest, p_clients_in_everyone: next.clientsInEveryone, p_everyone_staff_only: next.everyoneStaffOnly });
    if (r.error) { setS(prev); setMsg(errKey(r.error)); } else setMsg("msg.saved");
  }
  const rows: [keyof Settings, Key, Key][] = [
    ["guestToGuest", "msg.settings.g2g", "msg.settings.g2gHelp"],
    ["clientsInEveryone", "msg.settings.client", "msg.settings.clientHelp"],
    ["everyoneStaffOnly", "msg.settings.announce", "msg.settings.announceHelp"],
  ];
  return (
    <div className="mg-page">
      <div className="mg-page-head"><Link href="/messages" className="btn sm ghost">← {t("msg.title")}</Link><h1>{t("msg.settings.title")}</h1></div>
      <label className="mg-field"><span>{t("msg.project")}</span>
        <select className="input" value={p?.id ?? ""} onChange={(e) => { location.href = `/messages/settings/${e.target.value}`; }}>
          <option value="" disabled>{t("msg.chooseProject")}</option>
          {projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      {p && s && (
        <div className="h-panel stack">
          {rows.map(([k, label, help]) => (
            <label key={k} className="mg-set">
              <input type="checkbox" role="switch" checked={s[k]} data-setting={k} onChange={(e) => save({ ...s, [k]: e.target.checked })} />
              <span><b>{t(label)}</b><small>{t(help)}</small></span>
            </label>
          ))}
        </div>
      )}
      {msg && <p className={`mg-error ${msg === "msg.saved" ? "ok" : ""}`} role="alert">{t(msg)}</p>}
    </div>
  );
}
