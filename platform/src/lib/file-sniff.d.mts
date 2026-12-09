// Types for file-sniff.mjs (plain JavaScript so the node scripts can share it).
export function sniffFamily(b: Uint8Array): string | null;
export function checkUpload(head: Uint8Array, type: string, name: string): { ok: true; family: string } | { ok: false; reason: string };
