"use client";
import { useActionState } from "react";
import { createCompany } from "../actions";
import { useT } from "@/components/I18n";

export default function CreateCompanyForm() {
  const [state, action, pending] = useActionState(createCompany, null);
  const t = useT();
  return (
    <form action={action} className="stack">
      <label className="field">{t("onb.coName")}
        <input className="input" name="name" required maxLength={120} placeholder={t("onb.coNamePh")} autoFocus />
      </label>
      {state && !state.ok && <div className="notice bad">{state.error}</div>}
      <button className="btn primary" disabled={pending}>{pending ? t("onb.creating") : t("onb.create")}</button>
      <p className="faint">{t("onb.owner")}</p>
    </form>
  );
}
