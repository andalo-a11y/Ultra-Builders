"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { CompanyRole, GuestRole } from "@/lib/types";
import { GUEST_HELP, GUEST_LABEL } from "@/lib/roles";
import { inviteGuest, removeGuest, revokeInvite, setAssignment } from "@/app/actions";
import { useToast } from "@/components/Toast";
import { useT } from "@/components/I18n";
import Select from "@/components/Select";

export function Staff({ projectId, manager, staff }: { projectId: string; manager: boolean; staff: { id: string; name: string; email: string | null; role: CompanyRole; roleLabel: string; assigned: boolean }[] }) {
  const toast = useToast();
  const router = useRouter();
  const [, start] = useTransition();
  return (
    <div className="card" style={{ overflowX: "auto" }}>
      <table className="t">
        <thead><tr><th>Name</th><th>Role</th><th>On this project</th></tr></thead>
        <tbody>
          {staff.map((p) => (
            <tr key={p.id}>
              <td><div style={{ fontWeight: 600 }}>{p.name}</div><div className="faint">{p.email}</div></td>
              <td>{p.roleLabel}</td>
              <td>{p.role === "field"
                ? <label className="row" style={{ gap: 6 }}><input type="checkbox" defaultChecked={p.assigned} disabled={!manager}
                    onChange={(e) => start(async () => { const r = await setAssignment(projectId, p.id, e.target.checked); toast.show(r.ok ? "Saved" : r.error); router.refresh(); })} /> Assigned</label>
                : <span className="faint">Sees all projects</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Guests({ projectId, manager, guests, invites }: {
  projectId: string; manager: boolean;
  guests: { user_id: string; name: string; email: string | null; role: GuestRole; org_name: string | null }[];
  invites: { id: string; email: string; guest_role: GuestRole; org_name: string | null; expires_at: string; full_name?: string | null }[];
}) {
  const toast = useToast();
  const router = useRouter();
  const t = useT();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<GuestRole>("client");
  const [org, setOrg] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await inviteGuest(projectId, email.trim(), role, org.trim(), name.trim());
    setBusy(false);
    if (!r.ok) return toast.show(r.error);
    setLink(r.data); setEmail(""); setOrg(""); setName("");
    router.refresh();
  }

  return (
    <div className="stack">
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="t">
          <thead><tr><th>Name</th><th>Access</th><th /></tr></thead>
          <tbody>
            {guests.map((g) => (
              <tr key={g.user_id}>
                <td><div style={{ fontWeight: 600 }}>{g.name}</div><div className="faint">{g.email}</div></td>
                <td>{GUEST_LABEL[g.role]}{g.org_name && <span className="faint"> · {g.org_name}</span>}</td>
                <td style={{ textAlign: "right" }}>{manager && <button className="btn ghost sm danger" onClick={async () => { const r = await removeGuest(projectId, g.user_id); toast.show(r.ok ? "Access removed" : r.error); router.refresh(); }}>Remove</button>}</td>
              </tr>
            ))}
            {invites.map((i) => (
              <tr key={i.id}>
                <td><div style={{ fontWeight: 600 }}>{i.full_name || i.email}</div><div className="faint">{i.full_name ? `${i.email} · ` : ""}Invite pending · expires {new Date(i.expires_at).toLocaleDateString()}</div></td>
                <td>{GUEST_LABEL[i.guest_role]}{i.org_name && <span className="faint"> · {i.org_name}</span>}</td>
                <td style={{ textAlign: "right" }}>{manager && <button className="btn ghost sm" onClick={async () => { const r = await revokeInvite(i.id); toast.show(r.ok ? "Invite cancelled" : r.error); router.refresh(); }}>Cancel invite</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!guests.length && !invites.length && <div className="empty">No outside people yet.</div>}
      </div>

      {manager && (
        <form className="card pad stack" onSubmit={invite}>
          <h3>Invite someone outside your company</h3>
          <div className="row wrap">
            <label className="field grow">{t("off.tm.inviteName")}<input className="input" maxLength={120} value={name} autoComplete="off" placeholder={t("off.tm.inviteNameHint")} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field grow">Email<input className="input" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="field">They are the…
              <Select aria-label="They are the…" value={role} onChange={(v) => setRole(v as GuestRole)}
                options={(Object.keys(GUEST_LABEL) as GuestRole[]).map((r) => ({ value: r, label: GUEST_LABEL[r] }))} />
            </label>
            {role === "sub" && <label className="field grow">Sub’s company<input className="input" required maxLength={120} value={org} onChange={(e) => setOrg(e.target.value)} placeholder="e.g. Aplin Masonry" /></label>}
          </div>
          <p className="faint">{GUEST_HELP[role]}</p>
          <div><button className="btn primary" disabled={busy}>{busy ? "Creating…" : "Create invite link"}</button></div>
          {link && (
            <div className="notice ok stack" style={{ gap: 8 }}>
              <div>Invite created. Send this link to them yourself (text or email). It works once, only for that email address, and expires in 14 days.</div>
              <div className="row"><input className="input" readOnly value={link} onFocus={(e) => e.target.select()} />
                <button type="button" className="btn sm" onClick={() => { navigator.clipboard?.writeText(link); toast.show("Link copied"); }}>Copy</button></div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}

