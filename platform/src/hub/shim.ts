// Stands in for the artifact runtime (window.claude.use) so the Projects page runs unchanged on
// the website. Reads come from /api/hub/read, saves go to /api/hub/write (the database decides
// who may change what and keeps the previous version), uploads go straight to storage, and every
// ~10 seconds the page asks /api/hub/changes for what other people changed, then refreshes the
// screens that show it, so everyone sees the same thing.
import { PREP_JS } from "@/lib/file-types";

// Portals (0024): clients, subs and architects open the same page. Then reads come from /api/portal/read (only what
// their portal allows, built by the database), nothing is saved except a sub marking its own punch item Done
// (/api/portal/act), and live updates re-read the open lists every ~15 seconds (guests have no change feed).
export interface GuestShim { read: string; act: string | null; words: { viewOnly: string; cantSave: string } }

// Speed (owner 2026-12-09, "way too slow loading in or switching over to the project hub"):
//  - the browser keeps a copy of the lists it has opened (IndexedDB "ub-hub"), so the Hub draws at once from it and
//    then refreshes every list from the server as before (stale-while-revalidate; saves, the live feed and refused-save
//    rollbacks are unchanged). The copy is per person + company + role + money switch (`scope`): a different person,
//    company, role or money setting never reads it, and opening the Hub removes every other scope's copy. Loan numbers
//    (the one C3 field in records) are never written to it. It is deleted on sign-out (login page) and after 14 days
//    unused. Guests (portals) get no copy. DATA-MAP §8x "Browser copy of the Hub lists".
//  - the lists the page asked for first last time are asked for straight away, before the page's own code has even
//    loaded, in one request (`ubh-pre:<scope>` in localStorage: list names only, no record data).
//  - photo uploads also store a small preview (≤ 512 px) named "<file id>.thumb.jpg"; pictures in lists and grids ask
//    for it with /_blob/<id>?s=t (window.ubT), the viewer still opens the full photo.
export interface CacheScope { scope: string; company: string }

export function hubShim(me: string, guest: GuestShim | null = null, cache: CacheScope | null = null) {
  return `(function(){
${PREP_JS}
  var ME = ${JSON.stringify(me).replace(/</g, "\\u003c")};
  var GUEST = ${JSON.stringify(guest).replace(/</g, "\\u003c")};
  var SCOPE = GUEST ? null : ${JSON.stringify(cache ? cache.scope : null)};
  var CO = GUEST ? '' : ${JSON.stringify(cache ? "c=" + encodeURIComponent(cache.company) + "&" : "")};   // the company the page was built for: the server reads it without looking the person up again (the database still checks)
  // a small preview for pictures shown in lists and grids (falls back to the full file on the server when there is none)
  // Speed step 1 (owner OK 2026-12-09): staff pages get the storage links of a whole screen's pictures with the lists
  // themselves ("#links" from /api/hub/read, same rules as /_blob) instead of one /_blob request per picture. Kept for
  // 50 minutes (links last 60) in localStorage "ubh-lnk:<scope>" so a page drawn from the browser's copy uses them too;
  // removed with the Hub's copy when the sign-in page shows. An empty link means "use /_blob" (not a picture, or not
  // answered); anything not known goes through /_blob/<id>?s=t as before.
  var LNK = 'ubh-lnk:' + SCOPE, LINKS = {}, LINK_MS = 50 * 60e3;
  if (SCOPE) try { var lk = JSON.parse(localStorage.getItem(LNK) || '{}'), now0 = Date.now(); Object.keys(lk).forEach(function(k){ var x = lk[k]; if (Array.isArray(x) && x[1] > now0 && typeof x[0] === 'string' && (x[0] === '' || /^https?:\\/\\//.test(x[0]))) LINKS[k] = x; }); } catch (e) {}
  if (SCOPE) try { Object.keys(localStorage).forEach(function(k){ if (k.indexOf('ubh-lnk:') === 0 && k !== LNK) localStorage.removeItem(k); }); } catch (e) {}   // other people's / companies' / roles' links go
  function linkOf(id){ var x = LINKS[id]; return x && x[1] > Date.now() + 2 * 60e3 ? x[0] : null; }
  function linksHave(){ var out = [], t = Date.now() + 10 * 60e3; Object.keys(LINKS).forEach(function(k){ if (LINKS[k][1] > t) out.push(k.slice(0, 8)); }); return out.slice(0, 5000); }
  function linksAdd(m){
    if (!m || typeof m !== 'object' || !SCOPE) return;
    var exp = Date.now() + LINK_MS, n = 0;
    Object.keys(m).forEach(function(k){ if (/^[0-9a-f]{32}$/.test(k) && typeof m[k] === 'string') { LINKS[k] = [m[k], exp]; n++; } });
    if (!n) return;
    var now = Date.now(); Object.keys(LINKS).forEach(function(k){ if (LINKS[k][1] <= now) delete LINKS[k]; });
    try { localStorage.setItem(LNK, JSON.stringify(LINKS)); } catch (e) {}
  }
  window.ubT = function(u){
    if (typeof u !== 'string' || !/^\\/_blob\\/[0-9a-f]{32}$/.test(u)) return u;
    var l = linkOf(u.slice(7)); return l || u + '?s=t';
  };

  // ---- the browser's copy of the lists (see the note in src/hub/shim.ts) ----
  var DAY = 864e5, KEEP = 14 * DAY, idbP = null;
  function idb(){
    if (!SCOPE || !window.indexedDB) return Promise.resolve(null);
    if (!idbP) idbP = new Promise(function(ok){
      try {
        var r = indexedDB.open('ub-hub', 1);
        r.onupgradeneeded = function(){ r.result.createObjectStore('cols'); };
        r.onsuccess = function(){ ok(r.result); }; r.onerror = function(){ ok(null); }; r.onblocked = function(){ ok(null); };
      } catch (e) { ok(null); }
    });
    return idbP;
  }
  // All of this person's copies in one read: one answer early, instead of ~15 answers queued between the page's
  // scripts as they load (measured: the last list arrived ~900 ms after the first). Each kept list carries its name (p).
  var allP = null;
  function cacheAll(){
    if (!allP) allP = idb().then(function(db){
      if (!db) return {};
      return new Promise(function(ok){
        try {
          var q = db.transaction('cols').objectStore('cols').getAll(IDBKeyRange.bound(SCOPE + '|', SCOPE + '|\uffff'));
          q.onsuccess = function(){
            var o = {}, old = Date.now() - KEEP;
            (q.result || []).forEach(function(v){ if (v && typeof v.p === 'string' && v.at > old && v.m && typeof v.m === 'object') o[v.p] = v.m; });
            ok(o);
          };
          q.onerror = function(){ ok({}); };
        } catch (e) { ok({}); }
      });
    }).catch(function(){ return {}; });
    return allP;
  }
  function cacheGet(parent){
    return cacheAll().then(function(o){ var m = o[parent]; delete o[parent]; return m || null; });   // each copy is used once (the server's answer replaces it)
  }
  var NO_KEEP = {loanNumber:1, loanNo:1, loanno:1};   // C3 (DATA-MAP): never kept on the device
  function keepable(parent, m){
    if (parent !== 'projects') return m;
    var o = {}; Object.keys(m).forEach(function(id){ var d = m[id], c = {}; if (d && typeof d === 'object') { Object.keys(d).forEach(function(k){ if (!NO_KEEP[k]) c[k] = d[k]; }); o[id] = c; } else o[id] = d; });
    return o;
  }
  var putT = {}, putQ = {};
  function cachePut(parent){
    if (!SCOPE) return;
    putQ[parent] = 1;
    if (putT.t) return;
    putT.t = setTimeout(function(){
      var list = Object.keys(putQ); putQ = {}; putT.t = null;
      idb().then(function(db){
        if (!db) return;
        try { var s = db.transaction('cols', 'readwrite').objectStore('cols'); list.forEach(function(p){ if (cols[p]) s.put({at: Date.now(), p: p, m: keepable(p, cols[p])}, SCOPE + '|' + p); }); } catch (e) {}
      });
    }, 400);
  }
  function cachePrune(){   // other people's / companies' / roles' copies and old ones go
    idb().then(function(db){
      if (!db) return;
      try {
        var s = db.transaction('cols', 'readwrite').objectStore('cols'), c = s.openCursor();
        c.onsuccess = function(){ var x = c.result; if (!x) return; var k = String(x.key); if (k.indexOf(SCOPE + '|') !== 0 || !x.value || x.value.at < Date.now() - KEEP) x.delete(); x.continue(); };
      } catch (e) {}
    });
  }
  if (SCOPE) setTimeout(cachePrune, 4000);
  try { if (ME && !localStorage.getItem('ubp-me')) localStorage.setItem('ubp-me', ME); } catch (e) {}
  function clone(v){ return v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)); }
  // the same value whatever the key order (the database returns keys sorted; the page keeps its own order)
  function canon(v){
    if (isList(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(function(k){ return v[k] !== undefined; }).map(function(k){ return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    return v === undefined ? 'undefined' : JSON.stringify(v);
  }
  function same(a, b){ return canon(a) === canon(b); }
  function bad(r){
    if (r.status === 401 || r.redirected && /\\/login/.test(r.url)) { location.href = '/login?next=%2Fhub'; return Promise.reject(new Error('Please sign in again')); }
    return r.json().catch(function(){ return {}; }).then(function(j){ var e = new Error(j.error || ('the server said ' + r.status)); if (j.code) e.code = j.code; e.status = r.status; throw e; });
  }
  // a signed-out request is redirected to the sign-in page, which answers 200 with HTML: that is "sign in again", not
  // an answer to parse (pass B 2026-12-09: an expired session showed "Unexpected token '<'" and kept the unsaved row)
  function okJson(r){ return r.ok && !(r.redirected && /\\/login/.test(r.url)) ? r.json() : bad(r); }

  // ---- local copy of each collection the page has opened: parent -> {id: data} ----
  var cols = {}, loading = {}, listeners = [];   // listeners: {parent, id|null, cb}
  // Collections asked for in the same moment go to the server as one request (the page opens
  // ~15 at once when a project screen loads).
  var queue = [], queueT = null;
  function fetchMany(){
    var batch = queue; queue = []; queueT = null;
    var parents = batch.map(function(q){ return q.parent; });
    // staff: one POST for the whole batch (up to 200 lists; one server request and one database call, speed report
    // 2026-12-09); guests (portals) keep the 40-list GET of their own read
    // with the pictures' links ("#links"; staff with a kept copy only), except those it still has
    (GUEST || (!SCOPE && parents.length <= 40)
      ? fetch((GUEST ? GUEST.read : '/api/hub/read?' + CO) + 'parents=' + parents.map(encodeURIComponent).join('%7C'), {credentials:'same-origin', cache:'no-store'})
      : fetch('/api/hub/read', {method:'POST', credentials:'same-origin', cache:'no-store', headers:{'content-type':'application/json'}, body: JSON.stringify({parents: parents, c: CO ? decodeURIComponent(CO.slice(2, -1)) : null, links: !!SCOPE, have: SCOPE ? linksHave() : []})}))
      .then(function(r){ return okJson(r); })
      .then(function(all){ linksAdd(all && all['#links']); batch.forEach(function(q){ q.ok(all[q.parent] || []); }); }, function(e){ batch.forEach(function(q){ q.fail(e); }); });
  }
  function fetchCol(parent){
    return new Promise(function(ok, fail){
      queue.push({parent: parent, ok: ok, fail: fail});
      if (queue.length >= (GUEST ? 40 : 200)) { clearTimeout(queueT); fetchMany(); } else if (!queueT) queueT = setTimeout(fetchMany, 15);
    });
  }
  function toMap(rows){ var m = {}; rows.forEach(function(x){ m[x.id] = x.data; }); return m; }
  // The server's answer replaces the browser's copy, except records with own saves still on the way (they show the
  // newer local version until the save lands and the live feed brings it back).
  function fresh(parent, m){
    var was = cols[parent] || {};
    Object.keys(busy).forEach(function(p){ var i = p.lastIndexOf('/'); if (p.slice(0, i) === parent) { var id = p.slice(i + 1); if (id in was) m[id] = was[id]; else delete m[id]; } });
    cols[parent] = m;
    if (!same(was, m)) notify(parent);
  }
  // From the browser's copy at once when there is one; from the server always (it replaces the copy when it arrives).
  function load(parent){
    if (cols[parent]) return Promise.resolve(cols[parent]);
    if (!loading[parent]) loading[parent] = new Promise(function(ok, fail){
      var given = false;
      fetchCol(parent).then(function(rows){
        noteV(parent, rows);
        var m = toMap(rows);
        if (!cols[parent]) cols[parent] = m; else fresh(parent, m);
        cachePut(parent); startLive();
        if (!given) { given = true; ok(cols[parent]); }
      }, function(e){
        if (!given) { given = true; delete loading[parent]; fail(e); }   // already shown from the copy: the live feed keeps trying
      });
      cacheGet(parent).then(function(m){ if (m && !given && !cols[parent]) { cols[parent] = m; given = true; ok(m); } });
    });
    return loading[parent];
  }
  function colSnap(m){ var ids = Object.keys(m).sort(); return {size: ids.length, empty: !ids.length, docs: ids.map(function(id){ var d = m[id]; return {id: id, exists: true, data: function(){ return clone(d); }}; })}; }
  function docSnap(m, id){ var d = m[id]; return {id: id, exists: d !== undefined, data: function(){ return clone(d); }}; }
  function notify(parent, id){
    listeners.slice().forEach(function(l){
      if (l.parent !== parent || (l.id !== null && id !== undefined && l.id !== id)) return;
      try { l.cb(l.id === null ? colSnap(cols[parent]) : docSnap(cols[parent], l.id)); } catch (e) { console.error(e); }
    });
  }
  function listen(parent, id, cb, err){
    asked(parent);
    var l = {parent: parent, id: id, cb: cb}; listeners.push(l);
    load(parent).then(function(m){ if (listeners.indexOf(l) >= 0) cb(id === null ? colSnap(m) : docSnap(m, id)); }, function(e){ if (err) err(e); });
    return function(){ var i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
  }
  // Two people (or two tabs) with the same record open (pass B 2026-12-09, scripts/rehearsal/abuse.cjs): the page's
  // forms save the whole record as it was when the form opened plus what was typed, so a second save wiped what the
  // first one had just changed in other fields. The copy keeps the last few versions of each record it saw (hist) and
  // when a form opened (openAt); a form's save of an existing record is checked against the server's copy first and,
  // if someone else changed it since the form opened, only the fields this person changed are written over theirs.
  // Same field, same time (0034, docs/plans/hub-hardening.md): every save now says which version of the record it was
  // based on (rv, from /api/hub/read and the live feed) and the database refuses it if someone else saved in between.
  // Then this person's change is compared with theirs again: other fields are combined as above and sent again; if both
  // changed the same field, nothing is overwritten: the page shows "Someone else just changed this — here's their
  // version", with both values, and the person can re-apply their change or keep the other version.
  var hist = {}, openAt = 0, rv = {};
  function track(parent, id, before){ var p = parent + '/' + id, h = hist[p] || (hist[p] = []); h.push({t: Date.now(), before: clone(before), ver: rv[p]}); if (h.length > 8) h.shift(); }
  function baseAt(path, t){ var h = hist[path] || []; for (var i = 0; i < h.length; i++) if (h[i].t > t) return {v: h[i].before, ver: h[i].ver}; return null; }
  function noteV(parent, rows){ rows.forEach(function(x){ var p = parent + '/' + x.id; if (busy[p]) return; if (typeof x.v === 'number') rv[p] = x.v; else delete rv[p]; }); }
  // bookkeeping fields every save rewrites (not something two people "both changed")
  var STAMP = {updatedAt: 1, updatedBy: 1, updatedByName: 1};
  function isList(v){ return Object.prototype.toString.call(v) === '[object Array]'; }
  // lists (comments, attachments, …): theirs, plus what I added, minus what I removed
  function mergeList(b, m, t){
    var key = function(x){ return x && typeof x === 'object' && x.id !== undefined ? 'id:' + x.id : 'j:' + canon(x); };
    var inB = {}, inM = {}, inT = {}, out = [];
    (b || []).forEach(function(x){ inB[key(x)] = 1; }); m.forEach(function(x){ inM[key(x)] = 1; }); t.forEach(function(x){ inT[key(x)] = 1; });
    t.forEach(function(x){ var k = key(x); if (!(inB[k] && !inM[k])) out.push(x); });
    m.forEach(function(x){ var k = key(x); if (!inB[k] && !inT[k]) out.push(x); });
    return out;
  }
  function merge3(base, mine, theirs){
    var out = {}, keys = {}; [base, mine, theirs].forEach(function(o){ Object.keys(o || {}).forEach(function(k){ keys[k] = 1; }); });
    Object.keys(keys).forEach(function(k){ var b = (base || {})[k], m = mine[k], t = (theirs || {})[k];
      var v = STAMP[k] ? (m !== undefined ? m : t) : same(m, b) ? t : same(t, b) ? m
        : isList(m) && isList(t) && (b === undefined || isList(b)) ? mergeList(b, m, t) : m;
      if (v !== undefined) out[k] = v; });
    return out;
  }
  // the fields both people changed to different values (lists are combined instead, see mergeList)
  function clash(base, mine, theirs){
    var keys = {}, out = []; [base, mine, theirs].forEach(function(o){ Object.keys(o || {}).forEach(function(k){ keys[k] = 1; }); });
    Object.keys(keys).forEach(function(k){ var b = (base || {})[k], m = (mine || {})[k], t = (theirs || {})[k];
      if (STAMP[k] || same(m, b) || same(t, b) || same(m, t)) return;
      if (isList(m) && isList(t) && (b === undefined || isList(b))) return;
      out.push(k); });
    return out;
  }
  var CW = {
    en: {title: 'Someone else just changed this — here’s their version', body: 'You both changed the same thing. Their version is on the screen now; your change was not saved yet.',
         theirs: 'Theirs', yours: 'Yours', empty: '(empty)', mine: 'Re-apply my change', keep: 'Keep their version', gone: 'Someone else just deleted this. Your change was not saved.'},
    es: {title: 'Otra persona acaba de cambiar esto — esta es su versión', body: 'Los dos cambiaron lo mismo. Su versión ya está en la pantalla; su cambio todavía no se guardó.',
         theirs: 'De ellos', yours: 'Suyo', empty: '(vacío)', mine: 'Volver a aplicar mi cambio', keep: 'Quedarme con su versión', gone: 'Otra persona acaba de borrar esto. Su cambio no se guardó.'}
  };
  function cw(){ return CW[window.UB_LANG === 'es' ? 'es' : 'en']; }
  function show(v){
    if (v === undefined || v === null || v === '') return cw().empty;
    var s = typeof v === 'string' ? v : JSON.stringify(v);
    return s.length > 200 ? s.slice(0, 199) + '…' : s;
  }
  function fieldName(k){ var s = String(k).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
  // the dialog; built from text nodes only (record text never becomes HTML)
  function conflictBox(fields, theirs, mine, onMine){
    var w = cw(), old = document.getElementById('ub-conflict'); if (old) old.remove();
    var el = function(tag, css, text){ var e = document.createElement(tag); if (css) e.style.cssText = css; if (text !== undefined) e.textContent = text; return e; };
    var bg = el('div', 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px');
    bg.id = 'ub-conflict';
    var box = el('div', 'background:#fff;color:#111;max-width:480px;width:100%;max-height:80vh;overflow:auto;border-radius:12px;padding:18px 18px 14px;box-shadow:0 10px 40px rgba(0,0,0,.35);font:14px -apple-system,BlinkMacSystemFont,sans-serif');
    box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'ub-conflict-title');
    var h = el('h2', 'margin:0 0 8px;font-size:17px', w.title); h.id = 'ub-conflict-title'; box.appendChild(h);
    box.appendChild(el('p', 'margin:0 0 12px;color:#444', w.body));
    fields.forEach(function(k){
      var f = el('div', 'border-top:1px solid #e5e5e5;padding:8px 0'); f.className = 'ub-conflict-field'; f.setAttribute('data-field', k);
      f.appendChild(el('div', 'font-weight:600;margin-bottom:4px', fieldName(k)));
      var a = el('div', 'margin:2px 0'); a.appendChild(el('span', 'color:#666', w.theirs + ': ')); var at = el('span', '', show(theirs[k])); at.className = 'ub-conflict-theirs'; a.appendChild(at); f.appendChild(a);
      var b = el('div', 'margin:2px 0'); b.appendChild(el('span', 'color:#666', w.yours + ': ')); var bt = el('span', '', show(mine[k])); bt.className = 'ub-conflict-yours'; b.appendChild(bt); f.appendChild(b);
      box.appendChild(f);
    });
    var row = el('div', 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px');
    var bt = 'min-height:44px;padding:0 14px;border-radius:8px;font:inherit;font-weight:600;cursor:pointer';
    var keep = el('button', bt + ';background:#fff;color:#111;border:1px solid #bbb', w.keep); keep.type = 'button'; keep.id = 'ub-conflict-theirs';
    var redo = el('button', bt + ';background:#1f6feb;color:#fff;border:1px solid #1f6feb', w.mine); redo.type = 'button'; redo.id = 'ub-conflict-mine';
    var close = function(){ bg.remove(); document.removeEventListener('keydown', esc, true); };
    var esc = function(e){ if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    keep.onclick = close;
    redo.onclick = function(){ close(); onMine(); };
    row.appendChild(keep); row.appendChild(redo); box.appendChild(row); bg.appendChild(box);
    document.addEventListener('keydown', esc, true);
    document.body.appendChild(bg);
    try { redo.focus(); } catch (e) {}
  }
  try {
    new MutationObserver(function(list){ list.forEach(function(r){ var el = r.target; if (el && el.id === 'overlay' && !el.hidden) openAt = Date.now(); }); })
      .observe(document.documentElement, {attributes: true, subtree: true, attributeFilter: ['hidden']});
  } catch (e) {}
  function applyLocal(parent, id, data, quiet){   // data undefined = deleted; quiet = update the copy, don't redraw
    var m = cols[parent]; if (!m) return;
    if (data === undefined ? !(id in m) : same(m[id], data)) return;
    track(parent, id, m[id], data);
    if (data === undefined) delete m[id]; else m[id] = data;
    cachePut(parent);
    if (!quiet) notify(parent, id);
  }
  // Saving works like the artifact: the change shows on screen at once and the call returns right
  // away; the save itself goes to the server in the background, one at a time per record and in
  // the order made (so an older version can never land last). If the server refuses a save, the
  // page shows why and this tab reloads the true version of that list.
  //   ver[path]  = newest change number this tab knows for a record (feed entries older than it are skipped)
  //   busy[path] = own saves still on the way (feed entries for it wait until they land)
  var ver = {}, busy = {}, chain = {};
  var sayT = null;
  function say(msg){   // the Hub's own message bar (#toast), shown a little longer than usual
    try {
      var t = document.getElementById('toast'); if (!t) { alert(msg); return; }
      t.textContent = msg; t.hidden = false; clearTimeout(sayT); sayT = setTimeout(function(){ t.hidden = true; }, 6000);
    } catch (e) {}
  }
  function reload(parent){
    return fetchCol(parent)
      .then(function(rows){ var m = {}; rows.forEach(function(x){ m[x.id] = x.data; }); var was = cols[parent];
        if (was) Object.keys(Object.assign({}, was, m)).forEach(function(k){ if (!same(was[k], m[k])) track(parent, k, was[k], m[k]); });
        noteV(parent, rows);
        cols[parent] = m; cachePut(parent); if (!GUEST || !same(was, m)) notify(parent); })
      .catch(function(){});
  }
  addEventListener('beforeunload', function(e){ if (Object.keys(busy).length) { e.preventDefault(); e.returnValue = ''; } });

  // ---- saving ----
  var saidView = 0;
  function guestSave(path, op, data, parent, id){
    // the one write a guest has: a sub marks its own punch item Done (the database checks it is theirs)
    var cur = cols[parent] ? cols[parent][id] : undefined, m = /^projects\\/([^\\/]+)\\/punch$/.exec(parent);
    var next = op === 'merge' ? Object.assign({}, cur || {}, data || {}) : data;
    if (GUEST.act && m && op !== 'delete' && cur && cur.status !== 'done' && next && next.status === 'done') {
      applyLocal(parent, id, Object.assign({}, cur, {status: 'done'}));
      return fetch(GUEST.act, {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({kind: 'done', ref: m[1], doc: id})})
        .then(function(r){ return okJson(r); })
        .then(function(){ return reload(parent); }, function(e){ say(GUEST.words.cantSave + ((e && e.message) ? ' ' + e.message : '')); return reload(parent); });
    }
    if (Date.now() - saidView > 4000) { saidView = Date.now(); say(GUEST.words.viewOnly); }
    if (cols[parent]) notify(parent, id);   // put the screen back to what it was
    return Promise.resolve();
  }
  function save(path, op, data){
    var i = path.lastIndexOf('/'), parent = path.slice(0, i), id = path.slice(i + 1);
    if (GUEST) return guestSave(path, op, clone(data), parent, id);
    var known = !!cols[parent], cur = known ? cols[parent][id] : undefined;
    // a whole-record save of a record that exists, after a form opened: what it was then (see merge3 above)
    var b0 = op === 'set' && cur !== undefined && openAt ? baseAt(path, openAt) : null, base = b0 ? b0.v : cur, mine = clone(data);
    var check = op === 'set' && cur !== undefined && openAt > 0;
    // what this edit was based on, and the whole record as this person wants it (for the same-field check)
    var before = check && base ? base : cur;
    var want = op === 'merge' ? Object.assign({}, cur || {}, clone(data)) : clone(data);
    applyLocal(parent, id, op === 'delete' ? undefined : want);
    busy[path] = (busy[path] || 0) + 1;
    chain[path] = (chain[path] || Promise.resolve()).then(function(){
      // the version to send (read now, after any earlier save of this record landed): -1 for a new record, none for a
      // delete or when the database gave none (before 0034: the save is unversioned, as it always was)
      var v = op === 'delete' ? undefined : cur === undefined ? (known ? -1 : undefined) : rv[path];
      if (!check || !base) return {data: clone(data), v: v};
      if (b0 && typeof b0.ver === 'number') v = b0.ver;   // the version the form was opened on
      return fetchCol(parent).then(function(rows){
        var t, tv; rows.forEach(function(x){ if (x.id === id) { t = x.data; tv = x.v; } });
        if (t === undefined) return {data: clone(data), v: undefined};          // deleted meanwhile: saved again, as before
        if (same(t, base) || same(t, mine)) return {data: clone(data), v: typeof tv === 'number' ? tv : undefined};
        var cf = clash(base, mine, t);
        if (cf.length) return {conflict: {t: t, tv: tv, fields: cf}};
        var m = merge3(base, mine, t); applyLocal(parent, id, m);
        return {data: m, v: typeof tv === 'number' ? tv : undefined};
      }, function(){ return {data: clone(data), v: v}; });
    }).then(function(s){
      if (s.conflict) return conflicted(path, op, before, want, s.conflict);
      return send(path, op, s.data, s.v, before, want, 0);
    });
    return Promise.resolve();
  }
  function saveDone(path){ if (!--busy[path]) delete busy[path]; }
  function send(path, op, d, v, before, want, n){
    var i = path.lastIndexOf('/'), parent = path.slice(0, i), id = path.slice(i + 1);
    var b = {path: path, op: op, data: d === undefined ? null : d}; if (typeof v === 'number') b.base = v;
    return fetch('/api/hub/write', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify(b)})
      .then(function(r){ return okJson(r); })
      .then(function(j){
        saveDone(path);
        // a merge's result can include other people's fields, so let the feed bring the full record
        if (op !== 'merge' && j && typeof j.version === 'number' && j.version > (ver[path] || 0)) ver[path] = j.version;
        // the copy now matches the database at this version (a set writes the whole record; a versioned merge was
        // applied to exactly the version this copy had)
        if (op === 'delete') delete rv[path];
        else if (j && typeof j.version === 'number' && (op === 'set' || typeof v === 'number')) rv[path] = j.version;
        setTimeout(poll, 300);
      }, function(e){
        // someone else saved since the version sent: compare again (at most 3 times)
        if (e && e.status === 409 && typeof v === 'number' && n < 3) {
          return fetchCol(parent).then(function(rows){
            var t, tv; rows.forEach(function(x){ if (x.id === id) { t = x.data; tv = x.v; } });
            if (t === undefined) { saveDone(path); say(cw().gone); return reload(parent); }
            var cf = clash(before, want, t);
            if (cf.length) return conflicted(path, op, before, want, {t: t, tv: tv, fields: cf});
            var nd = op === 'merge' ? d : merge3(before, want, t), full = op === 'merge' ? Object.assign({}, t, d) : nd;
            applyLocal(parent, id, full);
            return send(path, op, nd, typeof tv === 'number' ? tv : undefined, t, full, n + 1);
          }, function(){ saveDone(path); say("Couldn't save: " + e.message); return reload(parent); });
        }
        saveDone(path);
        say("Couldn't save: " + ((e && e.message) || 'try again'));
        return reload(parent);
      });
  }
  // both changed the same field: show their version, keep this person's change only if they ask for it again
  function conflicted(path, op, before, want, c){
    var i = path.lastIndexOf('/'), parent = path.slice(0, i), id = path.slice(i + 1);
    saveDone(path);
    if (typeof c.tv === 'number') rv[path] = c.tv;
    applyLocal(parent, id, c.t);
    conflictBox(c.fields, c.t, want, function(){
      // re-apply: what is on the screen now (their version, or newer) with this person's changed fields on top,
      // based on the version on the screen (if it changed again meanwhile, the same check runs again)
      var now = (cols[parent] || {})[id];
      if (now === undefined) { say(cw().gone); return; }
      var mineOnly = pick(want, before), nd = Object.assign({}, now, mineOnly);
      if (same(nd, now)) return;
      var pv = rv[path];
      applyLocal(parent, id, nd);
      busy[path] = (busy[path] || 0) + 1;
      chain[path] = (chain[path] || Promise.resolve()).then(function(){
        return op === 'merge' ? send(path, 'merge', mineOnly, pv, now, nd, 0) : send(path, 'set', nd, pv, now, nd, 0);
      });
    });
  }
  function pick(want, before){ var o = {}; Object.keys(want || {}).forEach(function(k){ if (!same(want[k], (before || {})[k])) o[k] = want[k]; }); return o; }
  function newId(){ var a = new Uint8Array(10); crypto.getRandomValues(a); return Array.prototype.map.call(a, function(b){ return ('0' + b.toString(16)).slice(-2); }).join(''); }

  function collection(parent){
    return {
      onSnapshot: function(cb, err){ return listen(parent, null, cb, err); },
      get: function(){ asked(parent); return load(parent).then(colSnap); },
      add: function(data){ var id = newId(); return save(parent + '/' + id, 'set', data).then(function(){ return doc(parent + '/' + id); }); },
      doc: function(id){ return doc(parent + '/' + (id || newId())); }
    };
  }
  function doc(path){
    var i = path.lastIndexOf('/'), parent = path.slice(0, i), id = path.slice(i + 1);
    return {
      id: id,
      onSnapshot: function(cb, err){ return listen(parent, id, cb, err); },
      get: function(){ asked(parent); return load(parent).then(function(m){ return docSnap(m, id); }); },
      set: function(data, opt){ return save(path, opt && opt.merge ? 'merge' : 'set', data); },
      update: function(data){ return save(path, 'merge', data); },
      delete: function(){ return save(path, 'delete'); }
    };
  }

  // ---- live updates: ask for other people's changes every ~10 s (and when the tab comes back) ----
  var cursor = null, polling = false, timer = null, started = false;
  function poll(){
    if (cursor === null || polling) return;
    polling = true;
    fetch('/api/hub/changes?' + CO + 'after=' + cursor, {credentials:'same-origin', cache:'no-store'})
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(j){
        if (!j) return;
        var again = null;
        (j.changes || []).forEach(function(c){
          if (busy[c.path]) { if (again === null || c.seq < again) again = c.seq; return; }   // look again once our save lands
          if (c.seq <= (ver[c.path] || 0)) return;                                          // we already have newer
          ver[c.path] = c.seq;
          applyLocal(c.parent, c.id, c.op === 'delete' ? undefined : c.data);
          if (c.op === 'delete') delete rv[c.path]; else rv[c.path] = c.seq;   // a record's version is its latest change number
        });
        cursor = again === null ? j.head : Math.min(j.head, again - 1);
        if (j.more && again === null) setTimeout(poll, 50);
      })
      .catch(function(){})
      .then(function(){ polling = false; });
  }
  function startLive(){
    if (started) return; started = true;
    if (GUEST) {   // no change feed for guests: re-read the lists this page has open
      setInterval(function(){ if (!document.hidden) Object.keys(cols).forEach(function(p){ reload(p); }); }, 15000);
      return;
    }
    fetch('/api/hub/changes?' + CO + 'after=-1', {credentials:'same-origin', cache:'no-store'})
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(j){ if (!j) return; cursor = j.head; timer = setInterval(function(){ if (!document.hidden) poll(); }, 10000); });
    document.addEventListener('visibilitychange', function(){ if (!document.hidden) poll(); });
    addEventListener('focus', poll);
  }

  // ---- the first lists, asked for before the page's own code has loaded ----
  // What the page asked for in its first 4 s last time (list names only; the open project's id written as {p}) is
  // asked for here at once, in one request, for the project the page will open (the one it remembers).
  var T0 = Date.now(), PRE = 'ubh-pre:' + SCOPE, firstAsked = {}, LIST = /^[A-Za-z0-9_.~:@+-]{1,200}(\\/[A-Za-z0-9_.~:@+-]{1,200}){0,14}$/;
  var openPid = ''; try { openPid = localStorage.getItem('ubp-project') || ''; } catch (e) {}
  function asked(parent){ if (SCOPE && Date.now() - T0 < 4000) firstAsked[parent] = 1; }
  if (SCOPE) {
    try {
      var pre = JSON.parse(localStorage.getItem(PRE) || '[]');
      if (Array.isArray(pre)) pre.slice(0, 120).forEach(function(p){
        if (typeof p !== 'string') return;
        if (p.indexOf('{p}') >= 0) { if (!openPid || !LIST.test(openPid)) return; p = p.split('{p}').join(openPid); }
        if (LIST.test(p)) load(p).catch(function(){});
      });
    } catch (e) {}
    setTimeout(function(){
      var pref = openPid ? 'projects/' + openPid + '/' : null;
      var list = Object.keys(firstAsked).map(function(p){ return pref && p.indexOf(pref) === 0 ? 'projects/{p}/' + p.slice(pref.length) : p; });
      try { if (list.length) localStorage.setItem(PRE, JSON.stringify(list.slice(0, 120))); } catch (e) {}
    }, 4500);
  }

  var db = {collection: collection, doc: doc};

  // ---- files ----
  // A preview (≤ 512 px, JPEG) of a photo just uploaded, stored as its own file "<id>.thumb.jpg" with the same money
  // setting; /_blob/<id>?s=t serves it to anyone who may open the photo itself. Small pictures need none.
  var THUMB = 512;
  function thumbFor(id, blob, money){
    return createImageBitmap(blob).then(function(bmp){
      if (Math.max(bmp.width, bmp.height) <= THUMB * 1.25 && blob.size < 150000) { bmp.close && bmp.close(); return null; }
      var s = Math.min(1, THUMB / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close && bmp.close();
      return new Promise(function(res){ c.toBlob(res, 'image/jpeg', 0.74); });
    }).then(function(t){
      if (!t) return;
      return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({name: id + '.thumb.jpg', type: 'image/jpeg', size: t.size, money: money})})
        .then(function(r){ return r.ok ? r.json() : null; })
        .then(function(k){
          if (!k) return;
          return fetch(k.url, {method:'PUT', headers:{'content-type':'image/jpeg', 'x-upsert':'false'}, body: t})
            .then(function(r){ if (r.ok) return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({done: k.id})}); });
        });
    }).catch(function(){});
  }
  var assets = {
    // Every file goes through ubPrep first: allowed types only, up to 500 MB, photos redrawn so GPS/camera data never leaves the device.
    // A file is a money file (office only) when it goes on an invoice, estimate, change order, draw or budget, or is
    // added on a money tab, or is a change-order or contract document; everything else (punch, RFIs, schedule, photos, documents) every staff member can open.
    // opts.office: an office-only file (0050; the draw package with LABOR SUPPORT): only owner/admin/office can open it.
    upload: function(file, opts){
      if (GUEST) return Promise.reject(new Error(GUEST.words.viewOnly));
      var money = opts && typeof opts.money === 'boolean' ? opts.money
        : !!document.querySelector('#modal #i-save, #modal #e-save, #modal #co-save, #modal #d-save, #modal #b-save')
          || /^(co|contract)$/.test((document.querySelector('#modal #x-type') || {}).value || '')   // change-order and contract documents
          || /^(invoices|estimates|jobcost|budget|draws|changes|changeOrders)$/.test((document.querySelector('.tab[aria-selected="true"]') || {dataset:{}}).dataset.tab || '');
      return ubPrep(file).then(function(p){
        return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify(opts && opts.office === true ? {name: p.name, type: p.type, size: p.blob.size, money: true, office: true} : {name: p.name, type: p.type, size: p.blob.size, money: money})})
          .then(function(r){ return okJson(r); })
          .then(function(j){
            // XMLHttpRequest rather than fetch so a big plan set or video can show how far along it is
            return new Promise(function(res, rej){
              var x = new XMLHttpRequest();
              x.open('PUT', j.url); x.setRequestHeader('content-type', p.type); x.setRequestHeader('x-upsert', 'false');
              if (opts && opts.onProgress) x.upload.onprogress = function(e){ if (e.lengthComputable) opts.onProgress(e.loaded / e.total); };
              x.onload = function(){ x.status >= 200 && x.status < 300 ? res() : rej(new Error('the upload failed (' + x.status + ')')); };
              x.onerror = function(){ rej(new Error('the upload was cut off. Check the connection and try again.')); };
              x.send(p.blob);
            })
              .then(function(){ return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({done: j.id})}); })
              .then(function(r){
                if (!r.ok) return bad(r);
                if (/^image\\/(jpeg|png|webp)$/.test(p.type)) thumbFor(j.id, p.blob, money);   // in the background; a failure only means no preview
                return {id: j.id, url: '/_blob/' + j.id, name: p.name, contentType: p.type, sizeBytes: p.blob.size};
              });
          });
      });
    },
    prepare: ubPrep,
    delete: function(id){
      if (GUEST) return Promise.resolve();
      return fetch('/api/hub/forget', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({id: id})}).then(function(){});
    }
  };
  var downloads = {save: function(o){
    var url = URL.createObjectURL(o.data), a = document.createElement('a');
    a.href = url; a.download = o.filename || 'download'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 10000);
    return Promise.resolve();
  }};
  window.claude = {use: function(n){
    if (n === 'db') return Promise.resolve(db);
    if (n === 'assets') return Promise.resolve(assets);
    if (n === 'downloads') return Promise.resolve(downloads);
    return Promise.reject(new Error(n + ' is not available here'));
  }};
})();`;
}
