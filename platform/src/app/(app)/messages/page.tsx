import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgCompany, msgProjects } from "@/lib/messages-server";
import Messages from "@/components/messages/Messages";
export async function generateMetadata() { return { title: (await getT())("msg.title") }; }

// Messages (0029): the list of chats (phone: full screen; computer: list beside the chat). Staff of the active
// company and guests (clients, subs, architects) alike; the database shows each person only their own chats.
export default async function MessagesPage() {
  const ctx = await getCtx();
  const projects = await msgProjects(ctx);
  return <Messages projects={projects} company={msgCompany(ctx)} me={ctx.userId} current={null} view="list" noticeSeen={!!ctx.prefs.msgNotice} preview={ctx.prefs.msgPreview === "off" ? "off" : "on"} />;
}
