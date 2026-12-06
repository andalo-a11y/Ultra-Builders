"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CompanyRole } from "@/lib/types";
import { ROLE_HELP, ROLE_LABEL } from "@/lib/roles";
import { changeRole, setMoney, inviteStaff, newHubSyncKey, removeMember, renameCompany, revokeInvite, setCompanyDomain } from "@/app/actions";
import { useToast } from "@/components/Toast";

export function CompanyName({ id, name, canEdit }: { id: string; name: string; canEdit: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [v, setV] = useState(name);
  const [busy, setBusy] = useState(false);
  const changed = v.trim() !== name && !!v.trim();
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changed) return;
    setBusy(true); const r = await renameCompany(id, v.trim()); setBusy(false);
    toast.show(r.ok ? "Company name saved" : r.error); router.refresh();
  };
  return (
    <form className="card pad stack" onSubmit={save}>
      <label className="field">Company name
        <div className="row wrap">
          <input className="input" maxLength={120} value={v} readOnly={!canEdit} style={{ maxWidth: 420 }} onChange={(e) => setV(e.target.value)} />
          {canEdit && <button className="btn primary" disabled={!changed || busy}>{busy ? "Saving…" : "Save"}</button>}
        </div>
      </label>
      <p className="faint">{canEdit ? "Shown on the website, the Project Hub and to clients and subs (“Handled by …”). " : ""}Only people you invite can see anything in this company.</p>
    </form>
  );
}

export function MemberRow({ member, me, canEdit, viewerIsOwner }: { member: { id: string; role: CompanyRole; money: boolean; name: string; email: string | null }; me: string; canEdit: boolean; viewerIsOwner: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const roles = (Object.keys(ROLE_LABEL) as CompanyRole[]).filter((r) => r !== "owner" || viewerIsOwner);
  const self = member.id === me;
  return (
    <tr>
      <td><div style={{ fontWeight: 600 }}>{member.name}{self && <span className="faint"> (you)</span>}</div><div className="faint">{member.email}</div></td>
      <td>
        {canEdit && (member.role !== "owner" || viewerIsOwner) ? (
          <select className="input" style={{ maxWidth: 180 }} value={member.role} title={ROLE_HELP[member.role]}
            onChange={async (e) => { const r = await changeRole(member.id, e.target.value as CompanyRole); toast.show(r.ok ? "Role changed" : r.error); router.refresh(); }}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        ) : ROLE_LABEL[member.role]}
      </td>
      <td>
        {member.role !== "field" ? <span className="faint">Always</span>
          : canEdit ? (
            <label className="t-check" title="Can see and change bills, invoices, draws, budget and job cost">
              <input type="checkbox" checked={member.money} onChange={async (e) => { const r = await setMoney(member.id, e.target.checked); toast.show(r.ok ? (e.target.checked ? "Can handle money now" : "Money turned off") : r.error); router.refresh(); }} /> Can handle money
            </label>
          ) : member.money ? "Yes" : <span className="faint">No</span>}
      </td>
      <td style={{ textAlign: "right" }}>
        {(canEdit || self) && (
          <button className="btn ghost sm danger" onClick={async () => {
            if (!confirm) { setConfirm(true); setTimeout(() => setConfirm(false), 4000); return; }
            const r = await removeMember(member.id);
            toast.show(r.ok ? (self ? "You left the company" : "Removed") : r.error);
            router.refresh();
          }}>{confirm ? "Click again" : self ? "Leave" : "Remove"}</button>
        )}
      </td>
    </tr>
  );
}

export function PendingInvite({ invite }: { invite: { id: string; email: string; role: CompanyRole; expires_at: string } }) {
  const toast = useToast();
  const router = useRouter();
  return (
    <tr>
      <td><div style={{ fontWeight: 600 }}>{invite.email}</div><div className="faint">Invite pending · expires {new Date(invite.expires_at).toLocaleDateString()}</div></td>
      <td>{ROLE_LABEL[invite.role]}</td>
      <td />
      <td style={{ textAlign: "right" }}><button className="btn ghost sm" onClick={async () => { const r = await revokeInvite(invite.id); toast.show(r.ok ? "Invite cancelled" : r.error); router.refresh(); }}>Cancel invite</button></td>
    </tr>
  );
}

export function InviteStaff() {
  const toast = useToast();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<CompanyRole>("field");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="card pad stack" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const r = await inviteStaff(email.trim(), role);
      setBusy(false);
      if (!r.ok) return toast.show(r.error);
      setLink(r.data); setEmail(""); router.refresh();
    }}>
      <h3>Invite an employee</h3>
      <div className="row wrap">
        <label className="field grow">Email<input className="input" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Role
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as CompanyRole)}>
            {(["admin", "office", "field"] as CompanyRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </label>
      </div>
      <p className="faint">{ROLE_HELP[role]}</p>
      <div><button className="btn primary" disabled={busy}>{busy ? "Creating…" : "Create invite link"}</button></div>
      {link && (
        <div className="notice ok stack" style={{ gap: 8 }}>
          <div>Send this link to them. It works once, only for that email, and expires in 14 days.</div>
          <div className="row"><input className="input" readOnly value={link} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn sm" onClick={() => { navigator.clipboard?.writeText(link); toast.show("Link copied"); }}>Copy</button></div>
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
  async function make() {
    if (since && !confirm("Make a new key? The old one stops working right away, so the nightly copy needs the new one.")) return;
    setBusy(true); setErr(null);
    const r = await newHubSyncKey(companyId);
    setBusy(false);
    if (r.ok) setKey(r.data); else setErr(r.error);
  }
  return (
    <div className="card pad stack">
      <p className="muted">The nightly copy of the Projects app needs this key to update the Project Hub. {since ? `A key was made ${new Date(since).toLocaleDateString()}.` : "No key yet."}</p>
      {key ? (
        <div className="stack">
          <div className="notice ok">Copy this key now and paste it into the secure form Claude opens (not into the chat). It won’t be shown again.</div>
          <input className="input mono" readOnly value={key} onFocus={(e) => e.currentTarget.select()} />
        </div>
      ) : (
        <div><button type="button" className="btn" disabled={busy} onClick={make}>{busy ? "One moment…" : since ? "Make a new key" : "Make the key"}</button></div>
      )}
      {err && <div className="notice bad">{err}</div>}
    </div>
  );
}

// Owner: let anyone who signs in with the company's Google Workspace account in automatically.
export function DomainAccess({ companyId, current, suggested, isOwner }: { companyId: string; current: { domain: string; role: CompanyRole } | null; suggested: string; isOwner: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [role, setRole] = useState<CompanyRole>(current?.role ?? "field");
  const [busy, setBusy] = useState(false);
  const domain = current?.domain ?? suggested;
  const save = async (on: boolean, r: CompanyRole = role) => {
    setBusy(true);
    const res = await setCompanyDomain(companyId, on ? domain : null, r);
    setBusy(false);
    toast.show(res.ok ? (on ? "Automatic access is on" : "Automatic access is off") : res.error);
    router.refresh();
  };
  if (!domain) return null;
  return (
    <div className="card pad stack">
      <p>{current
        ? <>Anyone who signs in with a <b>@{current.domain}</b> Google account joins automatically as <b>{ROLE_LABEL[current.role]}</b> and goes straight to the Project Hub.</>
        : <>Let anyone who signs in with a <b>@{domain}</b> Google account join automatically (no invite needed) and go straight to the Project Hub.</>}</p>
      <p className="faint">Only Google sign-in counts, because Google proves they own that work account. People you remove don’t get back in automatically. Change anyone’s role in the list above.</p>
      {isOwner ? (
        <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <label className="row" style={{ gap: 6, alignItems: "center" }}>New people start as
            <select className="input" style={{ maxWidth: 160 }} value={role} disabled={busy}
              onChange={(e) => { const r = e.target.value as CompanyRole; setRole(r); if (current) save(true, r); }}>
              <option value="field">{ROLE_LABEL.field}</option>
              <option value="office">{ROLE_LABEL.office}</option>
            </select>
          </label>
          <button className={`btn ${current ? "" : "primary"}`} disabled={busy} onClick={() => save(!current)}>{current ? "Turn off" : "Turn on"}</button>
        </div>
      ) : <p className="faint">Only the owner can change this.</p>}
    </div>
  );
}
