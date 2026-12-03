// Prepares a file for upload, in the browser, before it leaves the device.
// Photos are redrawn onto a canvas and saved as a new JPEG. That drops ALL hidden photo data
// (GPS location, camera serial, time stamps) — owner decision 2026-12-03: strip GPS from job photos.
// Only JPEG/PNG/WebP photos (and anything the browser can open as a photo, e.g. iPhone HEIC on
// Safari) and real PDFs are accepted. The database and storage bucket enforce the same list.
export const MAX_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 4000;

export type Prepared = { ok: true; blob: Blob; name: string; type: string } | { ok: false; error: string };

export async function prepareUpload(file: File): Promise<Prepared> {
  if (file.size > MAX_BYTES) return { ok: false, error: `${file.name} is larger than 25 MB.` };
  const lower = file.name.toLowerCase();
  if (file.type === "image/svg+xml" || lower.endsWith(".svg")) return { ok: false, error: "SVG files can’t be uploaded. Use a photo or a PDF." };

  if (file.type === "application/pdf" || lower.endsWith(".pdf")) {
    const head = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
    if (head !== "%PDF-") return { ok: false, error: `${file.name} isn’t a real PDF.` };
    return { ok: true, blob: file, name: file.name, type: "application/pdf" };
  }

  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/.test(lower)) {
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      return { ok: false, error: `${file.name} couldn’t be opened as a photo. Try a JPEG or PNG.` };
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, error: "This browser can’t prepare photos for upload." };
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // transparent PNGs get a white background
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    if (!blob) return { ok: false, error: `${file.name} couldn’t be converted.` };
    if (blob.size > MAX_BYTES) return { ok: false, error: `${file.name} is still larger than 25 MB after resizing.` };
    return { ok: true, blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg", type: "image/jpeg" };
  }
  return { ok: false, error: `${file.name}: only photos and PDFs can be uploaded.` };
}
