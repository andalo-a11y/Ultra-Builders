"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

// Runs as the signed-in person; assistant_decide itself allows only the owner/admin.
export async function decide(id: string, approve: boolean, note: string) {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("assistant_decide", { p_id: id, p_approve: approve, p_note: note.slice(0, 2000) });
  revalidatePath("/inbox");
  if (error) return { ok: false as const, error: /Not allowed|permission/i.test(error.message) ? "You don’t have permission to do that." : "Couldn’t save that. Please try again." };
  return { ok: true as const, status: String(data) };
}

export async function saveSettings(cap: number, chatDays: number, instructions: string) {
  const ctx = await getCtx(); if (!ctx.active) return { ok: false as const, error: "No company" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("assistant_set", { p_company: ctx.active.id, p_cap: cap, p_chat_days: chatDays, p_instructions: instructions.slice(0, 8000) });
  revalidatePath("/settings/assistant");
  return error ? { ok: false as const, error: /Not allowed/i.test(error.message) ? "Only the owner or an admin can change this." : "Couldn’t save. Check the numbers and try again." } : { ok: true as const };
}
