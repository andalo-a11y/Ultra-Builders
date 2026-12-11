"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CompanyRole } from "@/lib/types";
import { roleHelpL, roleL, ROLE_LABEL } from "@/lib/roles";
import { useT } from "@/components/I18n";
import { Rich } from "@/lib/i18n/rich";
import { fmtDate } from "@/lib/i18n";
import { changeRole, setMoney, inviteStaff, newHubSyncKey, removeMember, renameCompany, revokeInvite, setCompanyDomain } from "@/app/actions";
import { useToast } from "@/components/Toast";
import Select from "@/components/Select";

export function CompanyName({ id, name, canEdit }: { id: string; name: string; canEdit: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const t = useT();
  const [v, setV] = useState(name);
  const [busy, setBusy] = useState(false);
  const changed = v.trim() !== name && !!v.trim();
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changed) return;
    setBusy(true); const r = await renameCompany(id, v.trim()); setBusy(false);
    toast.show(r.ok ? t("off.tm.nameSaved") : r.error); router.refresh();
  };
  return (
    <form className="card pad stack" onSubmit={save}>
      <label className="field">{t("off.tm.companyName")}
        <div className="row wrap">
          <input className="input" maxLength={120} value={v} readOnly={!canEdit} style={{ maxWidth: 420 }} onChange={(e) => setV(e.target.value)} />
          {canEdit && <button className="btn primary" disabled={!changed || busy}>{busy ? t("off.saving") : t("off.save")}</button>}
        </div>
      </label>
      <p className="faint">{canEdit ? t("off.tm.nameShown") + " " : ""}{t("off.tm.onlyInvited")}</p>
    </form>
  );
}

export function MemberRow({ member, me, canEdit, viewerIsOwner }: { member: { id: string; role: CompanyRole; money: boolean; name: string; email: string | null }; me: string; canEdit: boolean; viewerIsOwner: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const roles = (Object.keys(ROLE_LABEL) as CompanyRole[]).filter((r) => r !== "owner" || viewerIsOwner);
  const self = member.id === me;
  return (
    <tr>
      <td><div style={{ fontWeight: 600 }}>{member.name}{self && <span className="faint"> {t("off.tm.you")}</span>}</div><div className="faint">{member.email}</div></td>
      <td>
        {canEdit && (member.role !== "owner" || viewerIsOwner) ? (
          <Select style={{ maxWidth: 180 }} value={member.role} title={roleHelpL(t, member.role)} aria-label={`${t("off.tm.role")}: ${member.name}`}
            onChange={async (v) => { const r = await changeRole(member.id, v as CompanyRole); toast.show(r.ok ? t("off.tm.roleChanged") : r.error); router.refresh(); }}
            options={roles.map((r) => ({ value: r, label: roleL(t, r) }))} />
        ) : roleL(t, member.role)}
      </td>
      <td>
        {member.role !== "field" ? <span className="faint">{t("off.tm.always")}</span>
          : canEdit ? (
            <label className="t-check" title={t("off.tm.moneyTip")}>
              <input type="checkbox" checked={member.money} onChange={async (e) => { if (navigator.onLine === false) { toast.show(t("hub.offline.money")); return; }   // speed step 2: the money switch saves live only
                const r = await setMoney(member.id, e.target.checked); toast.show(r.ok ? (e.target.checked ? t("off.tm.moneyOn") : t("off.tm.moneyOff")) : r.error); router.refresh(); }} /> {t("off.tm.canMoney")}
            </label>
          ) : member.money ? t("off.yes") : <span className="faint">{t("off.no")}</span>}
      </td>
      <td style={{ textAlign: "right" }}>
        {(canEdit || self) && (
          <button className="btn ghost sm danger" onClick={async () => {
            if (!confirm) { setConfirm(true); setTimeout(() => setConfirm(false), 4000); return; }
            const r = await removeMember(member.id);
            toast.show(r.ok ? (self ? t("off.tm.left") : t("off.tm.removed")) : r.error);
            router.refresh();
          }}>{confirm ? t("off.tm.again") : self ? t("off.tm.leave") : t("off.tm.remove")}</button>
        )}
      </td>
    </tr>
  );
}

export function PendingInvite({ invite }: { invite: { id: string; email: string; role: CompanyRole; expires_at: string; full_name?: string | null } }) {
  const toast = useToast();
  const router = useRouter();
  const t = useT();
  return (
    <tr>
      <td><div style={{ fontWeight: 600 }}>{invite.full_name || invite.email}</div><div className="faint">{invite.full_name ? `${invite.email} · ` : ""}{t("off.tm.pending", { date: fmtDate(t.lang, invite.expires_at) })}</div></td>
      <td>{roleL(t, invite.role)}</td>
      <td />
      <td style={{ textAlign: "right" }}><button className="btn ghost sm" onClick={async () => { const r = await revokeInvite(invite.id); toast.show(r.ok ? t("off.tm.inviteCancelled") : r.error); router.refresh(); }}>{t("off.tm.cancelInvite")}</button></td>
    </tr>
  );
}

export function InviteStaff() {
  const toast = useToast();
  const router = useRouter();
  const t = useT();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<CompanyRole>("field");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="card pad stack" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const r = await inviteStaff(email.trim(), role, name.trim());
      setBusy(false);
      if (!r.ok) return toast.show(r.error);
      setLink(r.data); setEmail(""); setName(""); router.refresh();
    }}>
      <h3>{t("off.tm.invite")}</h3>
      <div className="row wrap">
        <label className="field grow">{t("off.tm.inviteName")}<input className="input" maxLength={120} value={name} autoComplete="off" placeholder={t("off.tm.inviteNameHint")} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field grow">{t("off.tm.email")}<input className="input" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">{t("off.tm.role")}
          <Select aria-label={t("off.tm.role")} value={role} onChange={(v) => setRole(v as CompanyRole)}
            options={(["admin", "office", "field"] as CompanyRole[]).map((r) => ({ value: r, label: roleL(t, r) }))} />
        </label>
      </div>
      <p className="faint">{roleHelpL(t, role)}</p>
      <div><button className="btn primary" disabled={busy}>{busy ? t("off.tm.creating") : t("off.tm.createLink")}</button></div>
      {link && (
        <div className="notice ok stack" style={{ gap: 8 }}>
          <div>{t("off.tm.sendLink")}</div>
          <div className="row"><input className="input" readOnly value={link} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn sm" onClick={() => { navigator.clipboard?.writeText(link); toast.show(t("off.tm.linkCopied")); }}>{t("off.tm.copy")}</button></div>
        </div>
      )}
    </form>
  );
}

// Project Hub sync key: lets the nightly copy write the Projects app's records into this site.
// Shown once; only a fingerprint is stored.
export function HubSyncKey({ companyId, since }: { companyId: string; since: string | null }) {
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const t = useT();
  async function make() {
    if (since && !confirm(t("off.tm.keyConfirm"))) return;
    setBusy(true); setErr(null);
    const r = await newHubSyncKey(companyId);
    setBusy(false);
    if (r.ok) setKey(r.data); else setErr(r.error);
  }
  return (
    <div className="card pad stack">
      <p className="muted">{t("off.tm.keyP")} {since ? t("off.tm.keyMade", { date: fmtDate(t.lang, since) }) : t("off.tm.noKey")}</p>
      {key ? (
        <div className="stack">
          <div className="notice ok">{t("off.tm.keyCopy")}</div>
          <input className="input mono" readOnly value={key} onFocus={(e) => e.currentTarget.select()} />
        </div>
      ) : (
        <div><button type="button" className="btn" disabled={busy} onClick={make}>{busy ? t("off.tm.moment") : since ? t("off.tm.newKey") : t("off.tm.makeKey")}</button></div>
      )}
      {err && <div className="notice bad">{err}</div>}
    </div>
  );
}

// Owner: let anyone who signs in with the company's Google Workspace account in automatically.
export function DomainAccess({ companyId, current, suggested, isOwner }: { companyId: string; current: { domain: string; role: CompanyRole } | null; suggested: string; isOwner: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const t = useT();
  const [role, setRole] = useState<CompanyRole>(current?.role ?? "field");
  const [busy, setBusy] = useState(false);
  const domain = current?.domain ?? suggested;
  const save = async (on: boolean, r: CompanyRole = role) => {
    setBusy(true);
    const res = await setCompanyDomain(companyId, on ? domain : null, r);
    setBusy(false);
    toast.show(res.ok ? (on ? t("off.tm.autoOn") : t("off.tm.autoOff")) : res.error);
    router.refresh();
  };
  if (!domain) return null;
  return (
    <div className="card pad stack">
      <p>{current
        ? <Rich text={t("off.tm.autoIs", { domain: current.domain, role: roleL(t, current.role) })} />
        : <Rich text={t("off.tm.autoLet", { domain })} />}</p>
      <p className="faint">{t("off.tm.autoP")}</p>
      {isOwner ? (
        <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <label className="row" style={{ gap: 6, alignItems: "center" }}>{t("off.tm.startAs")}
            <Select style={{ maxWidth: 160 }} value={role} disabled={busy} aria-label={t("off.tm.startAs")}
              onChange={(v) => { const r = v as CompanyRole; setRole(r); if (current) save(true, r); }}
              options={[{ value: "field", label: roleL(t, "field") }, { value: "office", label: roleL(t, "office") }]} />
          </label>
          <button className={`btn ${current ? "" : "primary"}`} disabled={busy} onClick={() => save(!current)}>{current ? t("off.tm.turnOff") : t("off.tm.turnOn")}</button>
        </div>
      ) : <p className="faint">{t("off.tm.onlyOwner")}</p>}
    </div>
  );
}
