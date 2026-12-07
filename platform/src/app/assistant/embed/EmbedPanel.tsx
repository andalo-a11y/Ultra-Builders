"use client";
// Inside the Hub's frame. Talks to the Hub page only through postMessage, and only with this same website:
//  from the Hub: {type:"ub-ai:context", context}  {type:"ub-ai:open"}
//  to the Hub:   {type:"ub-ai:ready"}  {type:"ub-ai:close"}  {type:"ub-ai:toggle"} (⌘J pressed inside the frame)
import { useEffect, useState } from "react";
import { AssistantPanel, type AiContext } from "@/components/Assistant";

const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : "");
function readContext(v: unknown): AiContext | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const project = str(o.project, 200);
  if (!project) return null;
  return { project, name: str(o.name, 200) || project, tab: str(o.tab, 20) || undefined, tabLabel: str(o.tabLabel, 60) || undefined };
}

export default function EmbedPanel({ companyId, canApprove }: { companyId: string; canApprove: boolean }) {
  const [context, setContext] = useState<AiContext | null>(null);
  const [cleared, setCleared] = useState<string | null>(null);   // project the person removed from "About"
  const [focusKey, setFocusKey] = useState(0);
  useEffect(() => {
    const framed = window.parent !== window;
    const tell = (type: string) => { if (framed) window.parent.postMessage({ type }, location.origin); };
    const onMsg = (e: MessageEvent) => {
      if (!framed || e.origin !== location.origin || e.source !== window.parent) return;
      const d = e.data as { type?: string; context?: unknown } | null;
      if (d?.type === "ub-ai:context") setContext(readContext(d.context));
      else if (d?.type === "ub-ai:open") setFocusKey((k) => k + 1);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j") { e.preventDefault(); tell("ub-ai:toggle"); }
      else if (e.key === "Escape") tell("ub-ai:close");
    };
    addEventListener("message", onMsg); addEventListener("keydown", onKey);
    tell("ub-ai:ready");
    return () => { removeEventListener("message", onMsg); removeEventListener("keydown", onKey); };
  }, []);
  const shown = context && context.project !== cleared ? context : null;
  return (
    <AssistantPanel embedded companyId={companyId} canApprove={canApprove} focusKey={focusKey} context={shown}
      onClearContext={() => setCleared(context?.project ?? null)}
      onClose={() => { if (window.parent !== window) window.parent.postMessage({ type: "ub-ai:close" }, location.origin); else location.href = "/home"; }} />
  );
}
