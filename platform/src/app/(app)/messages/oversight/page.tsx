import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgCompany, msgProjects } from "@/lib/messages-server";
import Oversight from "@/components/messages/Oversight";
export async function generateMetadata() { return { title: (await getT())("msg.oversight.title") }; }

// Oversight & export (owner, admin, office). Hidden from everyone else; msg_oversight / msg_export refuse them anyway.
export default async function OversightPage() {
  const ctx = await getCtx();
  const projects = (await msgProjects(ctx)).filter((p) => p.manager);
  const company = msgCompany(ctx);
  // company chats (0040) for owner/admin/office, even with no open project
  if (!projects.length && !company?.manager) redirect("/messages");
  return <Oversight projects={projects} company={company?.manager ? company : null} />;
}
