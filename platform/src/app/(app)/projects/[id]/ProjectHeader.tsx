import Link from "next/link";
import { shortAddress } from "@/lib/short-address";
import type { GuestRole, Project } from "@/lib/types";
import { guestL } from "@/lib/roles";
import { getT } from "@/lib/i18n/server";
import { HubLink } from "../../home/HubCard";

type Tab = "items" | "people" | "client" | "notes" | "share" | string;

// Title bar + tabs shared by every project screen. Clients and subs open the Project Hub itself for what is shared
// with them (Portals, 0024); owners/admins/office get "Share" (Portals, filtered to this project) on Hub projects.
export default async function ProjectHeader({ project, tab, manager, guestRole }: { project: Project; tab: Tab; manager: boolean; guestRole: GuestRole | null }) {
  const base = `/projects/${project.id}`;
  const t = await getT();
  return (
    <>
      <div className="top">
        <Link href="/projects" className="btn ghost sm" aria-label={t("off.ph.all")}>←</Link>
        <div className="grow" style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 18, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{project.name}</h1>
          <div className="faint">{[project.client_name, shortAddress(project.address)].filter(Boolean).join(" · ")}</div>
        </div>
        {!guestRole && project.hub_ref && <HubLink projectId={project.hub_ref} className="btn sm">{t("off.ph.openHub")}</HubLink>}
        {guestRole && <span className="chip">{t("off.ph.viewingAs", { role: guestL(t, guestRole) })}</span>}
      </div>
      {!guestRole && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <Link href={base} aria-current={tab === "items" ? "page" : undefined}>{t("off.ph.items")}</Link>
          <Link href={`${base}/notes`} aria-current={tab === "notes" ? "page" : undefined}>{t("off.ph.notes")}</Link>
          <Link href={`${base}/people`} aria-current={tab === "people" ? "page" : undefined}>{t("off.tm.people")}</Link>
          {manager && project.hub_ref && <Link href={`/portals?project=${project.id}`}>{t("off.ph.share")}</Link>}
          {manager && <Link href={`${base}/client-view`} aria-current={tab === "client" ? "page" : undefined}>👁 {t("off.cv.title")}</Link>}
        </div>
      )}
      {guestRole && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <Link href={base} aria-current={tab === "items" ? "page" : undefined}>{t("off.ph.items")}</Link>
          {project.hub_ref && <Link href="/hub">{t("off.ph.hub")}</Link>}
          {(guestRole === "client" || guestRole === "sub") && project.hub_ref && <Link href={`${base}/send`} aria-current={tab === "send" ? "page" : undefined}>{t("off.sd.title")}</Link>}
          {(guestRole === "client" || guestRole === "sub") && <Link href={`${base}/notes`} aria-current={tab === "notes" ? "page" : undefined}>{t("off.ph.datesNotes")}</Link>}
        </div>
      )}
    </>
  );
}
