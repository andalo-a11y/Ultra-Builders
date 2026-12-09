import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgCompany, msgProjects } from "@/lib/messages-server";
import Messages from "@/components/messages/Messages";
export async function generateMetadata() { return { title: (await getT())("msg.new") }; }

// New chat (0029): pick the project, then "Everyone", one person (1:1) or several (group). msg_people lists only the
// people this person may chat with (sub-to-sub only when the office switched it on for that project).
export default async function NewChatPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const ctx = await getCtx();
  const projects = await msgProjects(ctx);
  const sp = await searchParams;
  return <Messages projects={projects} company={msgCompany(ctx)} me={ctx.userId} current={null} view="new" noticeSeen={!!ctx.prefs.msgNotice} preview={ctx.prefs.msgPreview === "off" ? "off" : "on"}
    startProject={typeof sp.project === "string" ? sp.project : null} />;
}
