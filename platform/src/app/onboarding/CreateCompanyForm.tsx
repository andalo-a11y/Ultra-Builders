"use client";
import { useActionState } from "react";
import { createCompany } from "../actions";

export default function CreateCompanyForm() {
  const [state, action, pending] = useActionState(createCompany, null);
  return (
    <form action={action} className="stack">
      <label className="field">Company name
        <input className="input" name="name" required maxLength={120} placeholder="e.g. Ultra Builders LLC" autoFocus />
      </label>
      {state && !state.ok && <div className="notice bad">{state.error}</div>}
      <button className="btn primary" disabled={pending}>{pending ? "Creating…" : "Create company"}</button>
      <p className="faint">You’ll be the owner. You can invite your team next.</p>
    </form>
  );
}
