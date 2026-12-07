import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { assistantOn } from "@/lib/menu";
import EmbedPanel from "./EmbedPanel";

// The assistant panel alone, for the Project Hub (src/hub/assistant.ts shows it in a frame; the Hub isn't React).
// The ONLY page that may be framed, and only by this same website: frame-ancestors 'self' + X-Frame-Options SAMEORIGIN
// (src/lib/csp.ts, next.config.ts); every other page keeps 'none' / DENY. Signed-out people are sent to sign in by the
// middleware (and the sign-in page can't be framed); people whose role doesn't have the assistant get "not found".
export const metadata = { title: "Assistant", robots: { index: false } };

export default async function AssistantEmbed() {
  const ctx = await getCtx();
  if (!ctx.active || !assistantOn(ctx.active.role)) notFound();
  return <div className="ai-embed-root"><EmbedPanel companyId={ctx.active.id} canApprove={isAdmin(ctx.active.role)} /></div>;
}
