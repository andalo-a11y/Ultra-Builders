"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export async function saveSettings(cap: number, chatDays: number, instructions: string) {
  const ctx = await getCtx(); if (!ctx.active) return { ok: false as const, error: "No company" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("assistant_set", { p_company: ctx.active.id, p_cap: cap, p_chat_days: chatDays, p_instructions: instructions.slice(0, 8000) });
  revalidatePath("/settings/assistant");
  return error ? { ok: false as const, error: /Not allowed/i.test(error.message) ? "Only the owner or an admin can change this." : "Couldn’t save. Check the numbers and try again." } : { ok: true as const };
}

// Translation (0033): the company switch (owner/admin) and the company word list (owner/admin/office; the database checks).
export async function setTranslation(on: boolean) {
  const ctx = await getCtx(); if (!ctx.active) return { ok: false as const };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("translation_set", { p_company: ctx.active.id, p_on: on });
  revalidatePath("/settings/assistant");
  return { ok: !error };
}
export async function addWord(term: string, meaning: string) {
  const ctx = await getCtx(); if (!ctx.active) return { ok: false as const };
  const t = term.trim().slice(0, 80), m = meaning.trim().slice(0, 200);
  if (!t || !m || /[\r\n]/.test(t + m)) return { ok: false as const };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("translation_term_add", { p_company: ctx.active.id, p_term: t, p_meaning: m });
  revalidatePath("/settings/assistant");
  return { ok: !error };
}
export async function removeWord(id: string) {
  const ctx = await getCtx(); if (!ctx.active) return { ok: false as const };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("translation_term_remove", { p_company: ctx.active.id, p_id: id });
  revalidatePath("/settings/assistant");
  return { ok: !error };
}
