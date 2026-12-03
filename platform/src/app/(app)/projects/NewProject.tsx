"use client";
import { useActionState, useState } from "react";
import { createProject } from "@/app/actions";

export default function NewProject() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createProject, null);
  if (!open) return <div><button className="btn primary" onClick={() => setOpen(true)}>+ New project</button></div>;
  return (
    <form action={action} className="card pad stack" style={{ maxWidth: 560 }}>
      <h2>New project</h2>
      <label className="field">Name<input className="input" name="name" required autoFocus maxLength={160} placeholder="Usually the street address, e.g. 225 N Willow" /></label>
      <div className="row wrap">
        <label className="field grow">Client<input className="input" name="client_name" placeholder="Optional" maxLength={160} /></label>
        <label className="field grow">Address<input className="input" name="address" placeholder="Optional" maxLength={300} /></label>
      </div>
      {state && !state.ok && <div className="notice bad">{state.error}</div>}
      <div className="row"><button className="btn primary" disabled={pending}>{pending ? "Creating…" : "Create project"}</button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}
