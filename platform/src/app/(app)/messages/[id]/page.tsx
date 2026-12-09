import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgCompany, msgProjects } from "@/lib/messages-server";
import Messages from "@/components/messages/Messages";
export async function generateMetadata() { return { title: (await getT())("msg.title") }; }

// One chat (0029). The id alone grants nothing: msg_open refuses anyone who isn't in it (or the office, logged).
export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const ctx = await getCtx();
  const projects = await msgProjects(ctx);
  return <Messages projects={projects} company={msgCompany(ctx)} me={ctx.userId} current={id} view="chat" noticeSeen={!!ctx.prefs.msgNotice} preview={ctx.prefs.msgPreview === "off" ? "off" : "on"} />;
}
