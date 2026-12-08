import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgProjects } from "@/lib/messages-server";
import ChatSettings from "@/components/messages/ChatSettings";
export async function generateMetadata() { return { title: (await getT())("msg.settings.title") }; }

// Project chat settings (owner/admin/office). The page hides itself from others; the database refuses them anyway.
export default async function SettingsPage({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  const ctx = await getCtx();
  const projects = (await msgProjects(ctx)).filter((p) => p.manager);
  if (!projects.length) redirect("/messages");
  return <ChatSettings projects={projects} project={projects.some((p) => p.id === project) ? project : null} />;
}
