import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgProjects } from "@/lib/messages-server";
import ChatSettings from "@/components/messages/ChatSettings";
export async function generateMetadata() { return { title: (await getT())("msg.settings.title") }; }

export default async function SettingsPick() {
  const ctx = await getCtx();
  const projects = (await msgProjects(ctx)).filter((p) => p.manager);
  if (!projects.length) redirect("/messages");
  return <ChatSettings projects={projects} project={null} />;
}
