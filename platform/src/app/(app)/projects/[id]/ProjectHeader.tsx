import Link from "next/link";
import type { GuestRole, Project } from "@/lib/types";
import { GUEST_LABEL } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { sectionOf } from "@/lib/hub-share";
import { HubLink } from "../../home/HubCard";

type Tab = "items" | "people" | "client" | "notes" | "share" | string;

// Title bar + tabs shared by every project screen. Clients and subs also get a tab for each Hub section shared
// with them (0018); owners/admins/office get "Share" on Hub projects.
export default async function ProjectHeader({ project, tab, manager, guestRole }: { project: Project; tab: Tab; manager: boolean; guestRole: GuestRole | null }) {
  const base = `/projects/${project.id}`;
  let shared: { page: string; label: string }[] = [];
  if (guestRole && project.hub_ref) {
    const { data } = await (await supabaseServer()).rpc("guest_hub_sections", { p_project: project.id });
    shared = ((data ?? []) as { page: string }[]).map((x) => ({ page: x.page, label: sectionOf(x.page)?.label ?? "" })).filter((x) => x.label);
  }
  return (
    <>
      <div className="top">
        <Link href="/projects" className="btn ghost sm" aria-label="All projects">←</Link>
        <div className="grow" style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 18, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{project.name}</h1>
          <div className="faint">{[project.client_name, project.address].filter(Boolean).join(" · ")}</div>
        </div>
        {!guestRole && project.hub_ref && <HubLink projectId={project.hub_ref} className="btn sm">Open in Project Hub</HubLink>}
        {guestRole && <span className="chip">You’re viewing as {GUEST_LABEL[guestRole]}</span>}
      </div>
      {!guestRole && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <Link href={base} aria-current={tab === "items" ? "page" : undefined}>Items</Link>
          <Link href={`${base}/notes`} aria-current={tab === "notes" ? "page" : undefined}>Schedule notes</Link>
          <Link href={`${base}/people`} aria-current={tab === "people" ? "page" : undefined}>People</Link>
          {manager && project.hub_ref && <Link href={`${base}/share`} aria-current={tab === "share" ? "page" : undefined}>Share</Link>}
          {manager && <Link href={`${base}/client-view`} aria-current={tab === "client" ? "page" : undefined}>👁 Client &amp; sub views</Link>}
        </div>
      )}
      {guestRole && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <Link href={base} aria-current={tab === "items" ? "page" : undefined}>Items</Link>
          {shared.map((s) => <Link key={s.page} href={`${base}/shared/${s.page}`} aria-current={tab === s.page ? "page" : undefined}>{s.label}</Link>)}
          {(guestRole === "client" || guestRole === "sub") && project.hub_ref && <Link href={`${base}/send`} aria-current={tab === "send" ? "page" : undefined}>Send files to us</Link>}
          {(guestRole === "client" || guestRole === "sub") && <Link href={`${base}/notes`} aria-current={tab === "notes" ? "page" : undefined}>Dates &amp; notes for us</Link>}
        </div>
      )}
    </>
  );
}
