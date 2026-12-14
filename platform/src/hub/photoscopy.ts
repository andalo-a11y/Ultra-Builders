// Site Photos after the Dropbox → site copy job (scripts/photos-copy.mjs; owner OK 2026-12-14; plan
// docs/adr/plan-photos-copy.md; runbook docs/runbooks/photos-copy.md).
// A day folder the job has copied carries `copy: {at, left, videos}` on its photo record, and each copied photo's `f` is
// the viewing copy on our site (≈2,400 px; grids ask for its 640 px preview through window.ubT, src/hub/speed.ts).
// For those days:
//  - no "+N in Dropbox" tile: when a strip shows only some photos (Overview, calendar, inspections), "+N more" opens
//    the viewer on our site at the next photo; photos the job could not copy (left, e.g. HEIC) keep a "+N in Dropbox"
//    tile, and videos (which stay in Dropbox) get a "▶ N videos in Dropbox" tile to the day folder;
//  - the viewer drops "(N in the folder)" and its main button opens the full viewing copy on our site; the Dropbox
//    original stays one button further for staff ("Original in Dropbox ↗"). "Open folder in Dropbox" is unchanged.
// Days the job has not copied look exactly as before. Guests' records never carry `copy` or Dropbox links (the database
// builds theirs from f + name only), so their pages are unchanged.
// Like src/hub/notes.ts each hook names the exact text it expects once; a hook whose text moved is skipped (the page
// then shows those days the old way). Tested by scripts/rehearsal/photos-copy.mjs.

type Fix = { name: string; find: string; replace: string };

const MORE_OLD = 'function phMore(d, shown){ const n = (+d.count || 0) - shown; return n > 0 && dbxOk(d.folderUrl) ?';
const FIXES: Fix[] = [
  {
    name: "photos-copy-more",
    find: MORE_OLD,
    replace: `const ubPhPid = d => (photos.includes(d) ? pid : (Object.keys(company).find(k => ((company[k] || {}).photos || []).includes(d)) || pid));
function phMore(d, shown){
  const c = d && d.copy; if (!c || typeof c !== "object") return phMoreDbx(d, shown);
  const extra = phThumbs(d).length - shown, left = Math.max(0, Math.floor(+c.left || 0)), vids = Math.max(0, Math.floor(+c.videos || 0)), dbx = dbxOk(d.folderUrl);
  return (extra > 0 ? \`<button class="pht more" type="button" data-ph-lb="\${esc(ubPhPid(d))}|\${esc(d.id)}|\${shown}" title="\${LB("hub.pho.seeAll")}"><span>+\${extra}</span><small>\${LB("hub.pho.more")}</small></button>\` : "")
    + (left > 0 && dbx ? \`<a class="pht more" href="\${esc(d.folderUrl)}" target="_blank" rel="noopener" title="\${LB("hub.pho.dayFolderTip")}"><span>+\${left}</span><small>\${LB("hub.pho.inDropbox")}</small></a>\` : "")
    + (vids > 0 && dbx ? \`<a class="pht more ub-vid" href="\${esc(d.folderUrl)}" target="_blank" rel="noopener" title="\${LB("hub.pho.dayFolderTip")}"><span>▶ \${vids}</span><small>\${LB(vids === 1 ? "hub.pho.video.one" : "hub.pho.video.other")}</small></a>\` : "");
}
function phMoreDbx(d, shown){ const n = (+d.count || 0) - shown; return n > 0 && dbxOk(d.folderUrl) ?`,
  },
  {
    name: "photos-copy-viewer-count",
    find: '${+d.count > th.length ? ` (${LB("hub.pho.inFolder", {n:d.count})})` : ""}',
    replace: '${+d.count > th.length && !d.copy ? ` (${LB("hub.pho.inFolder", {n:d.count})})` : ""}',
  },
  {
    name: "photos-copy-viewer-full",
    find: '${dbxOk(t.url) ? `<a class="btn btn-sm btn-primary" href="${esc(t.url)}" target="_blank" rel="noopener">${LB("hub.pho.fullSize")}</a>` : ""}',
    replace: '${t.copied && PH_FILE.test(t.f || "") ? `<a class="btn btn-sm btn-primary" href="${esc(t.f)}" target="_blank" rel="noopener" data-ub-full="1">${LB("hub.pho.fullHere")}</a>${dbxOk(t.url) ? ` <a class="btn btn-sm" href="${esc(t.url)}" target="_blank" rel="noopener">${LB("hub.pho.original")}</a>` : ""}` : dbxOk(t.url) ? `<a class="btn btn-sm btn-primary" href="${esc(t.url)}" target="_blank" rel="noopener">${LB("hub.pho.fullSize")}</a>` : ""}',
  },
];

export const PHOTOS_COPY_FIXES = FIXES;

// Optional: each hook goes in only if its text is there exactly once; otherwise that part stays as it was.
export function withPhotosCopy(html: string): string {
  for (const f of FIXES) if (html.split(f.find).length === 2) html = html.replace(f.find, () => f.replace);
  return html;
}
