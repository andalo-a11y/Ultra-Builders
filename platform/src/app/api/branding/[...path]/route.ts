import { supabaseServer } from "@/lib/supabase/server";

// Company logo and background files (bucket "branding", migration 0015). Read with the viewer's own login, so the
// database decides: the company's staff and its clients/subs get the file, everyone else a 404.
// File names are random and never reused (a new logo is a new file), so the browser may keep them for a year.
const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(logo|bg)-[a-z0-9]{8,40}\.(png|jpg|webp)$/;
const TYPE: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!NAME.test(path)) return new Response("Not found", { status: 404 });
  const sb = await supabaseServer();
  const { data, error } = await sb.storage.from("branding").download(path);
  if (error || !data) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(data, {
    headers: {
      "Content-Type": TYPE[path.split(".").pop()!]!,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
