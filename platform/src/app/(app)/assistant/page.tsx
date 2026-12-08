import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { assistantOn } from "@/lib/menu";
import { supabaseServer } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { hubProjects } from "../time/data";
import AssistantPage from "./AssistantPage";
export async function generateMetadata() { return { title: (await getT())("aip.meta") }; }

// The Assistant page (owner 2026-12-09; replaces the Suggestions inbox): past chats on the left, the chat full size,
// and "What the assistant changed". Everything here is the signed-in person's own: chats and suggestions are private
// to them (RLS, migrations 0011 and 0028), so nobody, not even the owner, sees someone else's.
export default async function Assistant({ searchParams }: { searchParams: Promise<{ tab?: string; chat?: string }> }) {
  const ctx = await getCtx();
  if (!ctx.active || !assistantOn(ctx.active.role)) redirect("/home");
  const sb = await supabaseServer();
  const projects = await hubProjects(sb, ctx.active.id);
  const sp = await searchParams;
  const chat = typeof sp.chat === "string" && /^[0-9a-f-]{36}$/i.test(sp.chat) ? sp.chat : null;
  return <AssistantPage companyId={ctx.active.id} projects={Object.fromEntries(projects.map((p) => [p.id, p.name]))}
    tab={sp.tab === "changes" ? "changes" : "chat"} chat={chat} />;
}
