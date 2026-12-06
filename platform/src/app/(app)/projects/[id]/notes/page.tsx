import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import ProjectHeader from "../ProjectHeader";
import NotesBoard, { type GuestNote } from "./NotesBoard";
export const metadata = { title: "Schedule notes" };

// Schedule notes from clients and subs (0013 guest_notes, DATA-MAP §8k).
// Clients and subs add their own dated notes here; our staff on the project see everyone's and mark them.
// The database decides who sees what: a guest only ever gets their own notes back.
export default async function Notes({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getCtx();
  const data = await loadProject(id);
  const role = ctx.companies.find((c) => c.id === data.project.company_id)?.role ?? null;
  const guest = ctx.guestOf.find((g) => g.project_id === id) ?? null;
  const staff = !!role && (isManager(role) || data.assigned.has(ctx.userId));
  const canAdd = !role && (guest?.role === "client" || guest?.role === "sub");
  if (!staff && !canAdd) notFound();
  const sb = await supabaseServer();
  const { data: rows } = await sb.from("guest_notes")
    .select("id, author_id, author_role, author_org, kind, title, details, starts_on, ends_on, status, handled_at, created_at, updated_at")
    .eq("project_id", id).order("starts_on", { ascending: true, nullsFirst: false }).order("created_at");
  const names = Object.fromEntries(data.guests.map((g) => [g.user_id, g.name]));
  return (
    <>
      <ProjectHeader project={data.project} tab="notes" manager={isManager(role)} guestRole={role ? null : guest?.role ?? null} />
      <div className="page stack" style={{ gap: 18, maxWidth: 820 }}>
        <NotesBoard projectId={id} mode={staff ? "staff" : "guest"} notes={(rows ?? []) as GuestNote[]} names={names}
          guestRole={guest?.role === "sub" ? "sub" : "client"} builder={guest?.company_name || "the builder"} />
      </div>
    </>
  );
}
