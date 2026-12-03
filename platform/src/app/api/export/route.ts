import { NextResponse } from "next/server";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";

// Owners and admins download all of their company's records. The database checks the role.
export async function GET() {
  const ctx = await getCtx();
  if (!ctx.active) return NextResponse.json({ error: "No company" }, { status: 400 });
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("export_company", { p_company: ctx.active.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  const slug = ctx.active.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "company";
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="${slug}-export-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
