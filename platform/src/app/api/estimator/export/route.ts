import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";
import { loadBundle } from "@/lib/estimator/data";
import { buildWorkbook } from "@/lib/estimator/workbook";
import { clientSummaryPdf, lineItemPdf } from "@/lib/estimator/pdf";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The three Appel outputs for one estimate (playbook §13 workbook, Line Item Detail PDF, Client Summary PDF), built from
// what the signed-in person's database session returns: no money switch → no estimate → 404. kind=xlsx includes the
// six cost-database tabs (DB Rates … DB Sources); xlsx-lite leaves them out. Exports are in English, like the reference.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KINDS = ["xlsx", "xlsx-lite", "detail", "client"] as const;

export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const sp = request.nextUrl.searchParams, id = sp.get("id") ?? "", kind = sp.get("kind") as (typeof KINDS)[number];
  if (!UUID.test(id) || !KINDS.includes(kind)) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  const bundle = await loadBundle(c.sb, c.cid, c.ctx.active!.name, id, kind === "xlsx").catch(() => null);
  if (!bundle) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
  const today = new Date().toISOString().slice(0, 10);
  const wb = kind.startsWith("xlsx") ? await buildWorkbook(bundle, { withDb: kind === "xlsx", today }) : null;
  const base = (wb?.fileBase ?? `${bundle.project.name || bundle.takeoff.name}`).replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120) || "Estimate";
  let body: Uint8Array, type: string, name: string;
  if (wb) { body = wb.bytes; type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"; name = wb.fileName; }
  else if (kind === "detail") { body = await lineItemPdf(bundle); type = "application/pdf"; name = `${base}_Line_Item_Detail.pdf`; }
  else { body = await clientSummaryPdf(bundle); type = "application/pdf"; name = `${base}_Client_Summary.pdf`; }
  const safe = name.replace(/[^A-Za-z0-9._-]+/g, "_");
  return new NextResponse(Buffer.from(body), {
    headers: { ...NO_STORE, "content-type": type, "content-disposition": `attachment; filename="${safe}"`, "x-content-type-options": "nosniff" },
  });
}
