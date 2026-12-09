// What an uploaded file really is, from its first bytes (0034, docs/plans/hub-hardening.md). The browser already checks
// files before upload (src/lib/file-types.ts ubPrep), but anyone can skip the browser and call the upload API directly:
// a text or HTML file renamed "photo.jpg" and sent as image/jpeg. The website reads the first 4 KB of every Hub upload
// (/api/hub/upload, /api/guest/upload) and refuses it when those bytes don't match the type it was registered with,
// or the extension of its name, or aren't one of the kinds the site accepts (the list in file-types.ts / 0020).
// Plain JavaScript so the Claude scripts (node, no build step) can use the same rules.
//
// Kinds are compared by family, not exact type: a PNG sent as image/jpeg is still a picture (browsers show it), a
// password-protected .docx is an OLE file, Windows sends .csv as application/vnd.ms-excel. What is refused is a file
// whose bytes are a different family (text, HTML, a zip, a program… named .jpg) or no accepted kind at all.

/** @param {Uint8Array} b @param {number} at @param {string} s */
const has = (b, at, s) => b.length >= at + s.length && [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"]);
const QT_ATOMS = ["moov", "mdat", "wide", "free", "skip", "pnot"];

/**
 * The family of a file's first bytes: "image", "pdf", "video", "office", "cad", "text", or null (none we accept).
 * @param {Uint8Array} b
 * @returns {string | null}
 */
export function sniffFamily(b) {
  if (!b || !b.length) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image";                         // JPEG
  if (has(b, 0, "\x89PNG\r\n\x1a\n")) return "image";                                          // PNG
  if (has(b, 0, "GIF87a") || has(b, 0, "GIF89a")) return "image";                              // GIF
  if (has(b, 0, "RIFF") && has(b, 8, "WEBP")) return "image";                                  // WebP
  if (has(b, 4, "ftyp")) {                                                                     // ISO media: HEIC/HEIF or MP4/MOV
    const brand = String.fromCharCode(...b.slice(8, 12));
    return HEIF_BRANDS.has(brand) ? "image" : "video";
  }
  if (QT_ATOMS.some((a) => has(b, 4, a))) return "video";                                      // older QuickTime
  if (has(b, 0, "\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")) return "office";                          // Word/Excel/PowerPoint 97-2003 (OLE)
  if (has(b, 0, "PK\x03\x04") || has(b, 0, "PK\x05\x06")) return "office";                     // .docx/.xlsx/.pptx (zip)
  if (/^AC1\d{3}$/.test(String.fromCharCode(...b.slice(0, 6)))) return "cad";                  // DWG
  if (has(b, 0, "AutoCAD Binary DXF")) return "cad";                                           // binary DXF
  const head = b.slice(0, 1024);
  for (let i = 0; i + 4 < head.length; i++) if (has(head, i, "%PDF-")) return "pdf";          // PDF (the marker may follow junk)
  return isText(b) ? "text" : null;
}

// Plain text (CSV, TXT, ASCII DXF): no NUL bytes or other control characters, and not a web page, SVG or script.
/** @param {Uint8Array} b */
function isText(b) {
  for (const c of b) if (c === 0 || (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12)) return false;
  const s = new TextDecoder("utf-8", { fatal: false }).decode(b.slice(0, 1024)).replace(/^﻿/, "").trimStart().toLowerCase();
  return !/^<(!doctype|html|head|body|svg|script|\?xml|iframe|object|embed|meta|style|a[\s>]|img|div)/.test(s);
}

const TYPE_FAMILY = /** @type {Record<string, string[]>} */ ({
  "image/jpeg": ["image"], "image/png": ["image"], "image/webp": ["image"], "image/gif": ["image"], "image/heic": ["image"], "image/heif": ["image"],
  "application/pdf": ["pdf"],
  "video/mp4": ["video"], "video/quicktime": ["video"],
  "application/msword": ["office"], "application/vnd.ms-powerpoint": ["office"], "application/vnd.ms-excel": ["office", "text"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["office"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["office"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["office"],
  "image/vnd.dwg": ["cad"], "image/vnd.dxf": ["cad", "text"],
  "text/csv": ["text"], "text/plain": ["text"],
});
const EXT_FAMILY = /** @type {Record<string, string[]>} */ ({
  jpg: ["image"], jpeg: ["image"], jfif: ["image"], png: ["image"], webp: ["image"], gif: ["image"], heic: ["image"], heif: ["image"],
  pdf: ["pdf"], mp4: ["video"], m4v: ["video"], mov: ["video"],
  doc: ["office"], xls: ["office", "text"], ppt: ["office"], docx: ["office"], xlsx: ["office"], pptx: ["office"],
  dwg: ["cad"], dxf: ["cad", "text"], csv: ["text"], txt: ["text"],
});
// never accepted, whatever the bytes and the type say
const BAD_EXT = /^(html?|xhtml|shtml|svgz?|xml|xsl|js|mjs|cjs|exe|com|bat|cmd|ps1|sh|msi|dll|jar|php|asp|aspx|jsp|hta|vbs|wsf|swf)$/;

/**
 * Checks an upload's first bytes against the type it was registered with and the extension of its name.
 * @param {Uint8Array} head the first bytes (4 KB is plenty)
 * @param {string} type the content type the upload was registered with
 * @param {string} name the file name
 * @returns {{ ok: true, family: string } | { ok: false, reason: string }}
 */
export function checkUpload(head, type, name) {
  const want = TYPE_FAMILY[String(type || "").toLowerCase()];
  if (!want) return { ok: false, reason: "That kind of file can’t be added." };
  const ext = (/\.([a-z0-9]+)$/i.exec(String(name || "")) || [])[1]?.toLowerCase() ?? "";
  if (BAD_EXT.test(ext)) return { ok: false, reason: "That kind of file can’t be added." };
  const fam = sniffFamily(head);
  if (!fam) return { ok: false, reason: "That file isn’t a photo, PDF, video, Office, CSV or CAD file, so it wasn’t added." };
  if (!want.includes(fam)) return { ok: false, reason: `That file’s contents don’t match its type (it isn’t really ${label(want[0])}), so it wasn’t added.` };
  const byExt = EXT_FAMILY[ext];
  if (byExt && !byExt.includes(fam)) return { ok: false, reason: `That file’s contents don’t match its name (.${ext}), so it wasn’t added.` };
  return { ok: true, family: fam };
}
/** @param {string} f */
const label = (f) => ({ image: "a photo", pdf: "a PDF", video: "a video", office: "an Office file", cad: "a CAD drawing", text: "a text file" })[f] || "that kind of file";
