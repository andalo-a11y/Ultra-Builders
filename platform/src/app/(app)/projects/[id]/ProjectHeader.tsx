import Link from "next/link";
import type { GuestRole, Project } from "@/lib/types";
import { GUEST_LABEL } from "@/lib/roles";
import { HubLink } from "../../home/HubCard";

type Tab = "items" | "people" | "client" | "notes" | "share" | string;

// Title bar + tabs shared by every project screen. Clients and subs open the Project Hub itself for what is shared
// with them (Portals, 0024); owners/admins/office get "Share" (Portals, filtered to this project) on Hub projects.
export default async function ProjectHeader({ project, tab, manager, guestRole }: { project: Project; tab: Tab; manager: boolean; guestRole: GuestRole | null }) {
  const base = `/projects/${project.id}`;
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
          {manager && project.hub_ref && <Link href={`/portals?project=${project.id}`}>Share</Link>}
          {manager && <Link href={`${base}/client-view`} aria-current={tab === "client" ? "page" : undefined}>👁 Client &amp; sub views</Link>}
        </div>
      )}
      {guestRole && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <Link href={base} aria-current={tab === "items" ? "page" : undefined}>Items</Link>
          {project.hub_ref && <Link href="/hub">Project Hub</Link>}
          {(guestRole === "client" || guestRole === "sub") && project.hub_ref && <Link href={`${base}/send`} aria-current={tab === "send" ? "page" : undefined}>Send files to us</Link>}
          {(guestRole === "client" || guestRole === "sub") && <Link href={`${base}/notes`} aria-current={tab === "notes" ? "page" : undefined}>Dates &amp; notes for us</Link>}
        </div>
      )}
    </>
  );
}
