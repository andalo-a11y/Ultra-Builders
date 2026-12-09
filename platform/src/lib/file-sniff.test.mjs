// node src/lib/file-sniff.test.mjs — the upload content check (0034, docs/plans/hub-hardening.md)
import { checkUpload, sniffFamily } from "./file-sniff.mjs";

let fail = 0, n = 0;
const ok = (c, why) => { n++; if (!c) { fail++; console.log("FAIL", why); } };
const B = (...parts) => new Uint8Array(Buffer.concat(parts.map((p) => typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));
const pad = (b, len = 64) => B(b, new Uint8Array(len));

const jpeg = pad(B([0xff, 0xd8, 0xff, 0xe0]));
const png = pad(B("\x89PNG\r\n\x1a\n"));
const gif = pad(B("GIF89a"));
const webp = pad(B("RIFF\x00\x00\x00\x00WEBPVP8 "));
const heic = pad(B("\x00\x00\x00\x18ftypheic"));
const mp4 = pad(B("\x00\x00\x00\x18ftypisom"));
const mov = pad(B("\x00\x00\x00\x14ftypqt  "));
const oldMov = pad(B("\x00\x00\x00\x08wide"));
const pdf = B("%PDF-1.4\n1 0 obj<<>>endobj\n");
const pdfLate = B("\r\n\r\n%PDF-1.7\n");
const ole = pad(B("\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"));
const zip = pad(B("PK\x03\x04"));
const dwg = pad(B("AC1032"));
const csv = B("date,vendor,amount\n2026-12-01,Example Lumber,1850.00\n");
const dxf = B("  0\r\nSECTION\r\n  2\r\nHEADER\r\n");
const text = B("This is a text file pretending to be a photo.\n".repeat(20));
const html = B("<!doctype html><script>alert(1)</script>");
const svg = B('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const svg2 = B([0xef, 0xbb, 0xbf], '  <svg onload="alert(1)"/>');
const elf = pad(B("\x7fELF\x02\x01\x01"));

for (const [b, f, w] of [[jpeg, "image", "jpeg"], [png, "image", "png"], [gif, "image", "gif"], [webp, "image", "webp"], [heic, "image", "heic"],
  [mp4, "video", "mp4"], [mov, "video", "mov"], [oldMov, "video", "old mov"], [pdf, "pdf", "pdf"], [pdfLate, "pdf", "pdf after junk"],
  [ole, "office", "ole"], [zip, "office", "zip"], [dwg, "cad", "dwg"], [csv, "text", "csv"], [dxf, "text", "dxf"], [text, "text", "text"],
  [html, null, "html"], [svg, null, "svg"], [svg2, null, "svg with BOM"], [elf, null, "program"], [new Uint8Array(0), null, "empty"]]) {
  ok(sniffFamily(b) === f, `${w} → ${sniffFamily(b)}, expected ${f}`);
}

// accepted: what the site's own upload sends
const yes = [[jpeg, "image/jpeg", "photo.jpg"], [jpeg, "image/jpeg", "0123.thumb.jpg"], [png, "image/png", "shot.png"], [png, "image/jpeg", "shot.jpg"],
  [heic, "image/heic", "IMG_1.HEIC"], [heic, "image/heif", "IMG_1.heif"], [webp, "image/webp", "a.webp"], [gif, "image/gif", "a.gif"],
  [pdf, "application/pdf", "plan.pdf"], [mp4, "video/mp4", "walk.mp4"], [mov, "video/quicktime", "walk.MOV"], [zip, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "spec.docx"],
  [ole, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "locked.xlsx"], [ole, "application/msword", "old.doc"],
  [csv, "text/csv", "bills.csv"], [csv, "application/vnd.ms-excel", "bills.csv"], [text, "text/plain", "notes.txt"], [dwg, "image/vnd.dwg", "detail.dwg"],
  [dxf, "image/vnd.dxf", "detail.dxf"], [jpeg, "image/jpeg", "no-extension"]];
for (const [b, t, nm] of yes) { const r = checkUpload(b, t, nm); ok(r.ok, `${nm} as ${t} refused: ${r.reason}`); }

// refused: the browser check skipped
const no = [[text, "image/jpeg", "not-a-photo.jpg"], [html, "image/jpeg", "photo.jpg"], [svg, "image/png", "logo.png"], [html, "text/plain", "page.txt"],
  [html, "text/html", "page.html"], [jpeg, "image/jpeg", "evil.html"], [jpeg, "image/jpeg", "x.svg"], [zip, "image/jpeg", "photo.jpg"],
  [text, "application/pdf", "fake.pdf"], [jpeg, "application/pdf", "scan.pdf"], [elf, "video/mp4", "clip.mp4"], [text, "application/msword", "a.doc"],
  [pdf, "image/jpeg", "doc.jpg"], [jpeg, "text/csv", "bills.csv"], [png, "image/png", "photo.pdf"], [new Uint8Array(0), "image/jpeg", "empty.jpg"],
  [jpeg, "image/svg+xml", "a.svg"], [jpeg, "application/octet-stream", "a.jpg"]];
for (const [b, t, nm] of no) { const r = checkUpload(b, t, nm); ok(!r.ok && typeof r.reason === "string" && r.reason.length > 10, `${nm} as ${t} accepted`); }

console.log(fail ? `file-sniff: ${fail} of ${n} checks FAILED` : `file-sniff: all ${n} checks passed`);
process.exit(fail ? 1 : 0);
