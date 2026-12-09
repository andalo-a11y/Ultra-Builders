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
  window.ubT = function(u){ return typeof u === 'string' && /^\\/_blob\\/[0-9a-f]{32}$/.test(u) ? u + '?s=t' : u; };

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
  function same(a, b){ return JSON.stringify(a) === JSON.stringify(b); }
  function bad(r){
    if (r.status === 401 || r.redirected && /\\/login/.test(r.url)) { location.href = '/login?next=%2Fhub'; return Promise.reject(new Error('Please sign in again')); }
    return r.json().catch(function(){ return {}; }).then(function(j){ var e = new Error(j.error || ('the server said ' + r.status)); if (j.code) e.code = j.code; throw e; });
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
    (GUEST || parents.length <= 40
      ? fetch((GUEST ? GUEST.read : '/api/hub/read?' + CO) + 'parents=' + parents.map(encodeURIComponent).join('%7C'), {credentials:'same-origin', cache:'no-store'})
      : fetch('/api/hub/read', {method:'POST', credentials:'same-origin', cache:'no-store', headers:{'content-type':'application/json'}, body: JSON.stringify({parents: parents, c: CO ? decodeURIComponent(CO.slice(2, -1)) : null})}))
      .then(function(r){ return okJson(r); })
      .then(function(all){ batch.forEach(function(q){ q.ok(all[q.parent] || []); }); }, function(e){ batch.forEach(function(q){ q.fail(e); }); });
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
  var hist = {}, openAt = 0;
  function track(parent, id, before){ var p = parent + '/' + id, h = hist[p] || (hist[p] = []); h.push({t: Date.now(), before: clone(before)}); if (h.length > 8) h.shift(); }
  function baseAt(path, t){ var h = hist[path] || []; for (var i = 0; i < h.length; i++) if (h[i].t > t) return {v: h[i].before}; return null; }
  function merge3(base, mine, theirs){
    var out = {}, keys = {}; [base, mine, theirs].forEach(function(o){ Object.keys(o || {}).forEach(function(k){ keys[k] = 1; }); });
    Object.keys(keys).forEach(function(k){ var b = (base || {})[k], m = mine[k], t = theirs[k];
      var v = same(m, b) ? t : m; if (v !== undefined) out[k] = v; });
    return out;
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
    var body = JSON.stringify({path: path, op: op, data: data === undefined ? null : clone(data)});
    var cur = cols[parent] ? cols[parent][id] : undefined;
    // a whole-record save of a record that exists, after a form opened: what it was then (see merge3 above)
    var b0 = op === 'set' && cur !== undefined && openAt ? baseAt(path, openAt) : null, base = b0 ? b0.v : cur, mine = clone(data);
    var check = op === 'set' && cur !== undefined && openAt > 0;
    applyLocal(parent, id, op === 'delete' ? undefined : op === 'merge' ? Object.assign({}, cur || {}, clone(data)) : clone(data));
    busy[path] = (busy[path] || 0) + 1;
    var done = function(){ if (!--busy[path]) delete busy[path]; };
    chain[path] = (chain[path] || Promise.resolve()).then(function(){
      if (!check || !base) return body;
      return fetchCol(parent).then(function(rows){
        var t = null; rows.forEach(function(x){ if (x.id === id) t = x.data; });
        if (!t || same(t, base) || same(t, mine)) return body;
        var m = merge3(base, mine, t); applyLocal(parent, id, m);
        return JSON.stringify({path: path, op: op, data: m});
      }, function(){ return body; });
    }).then(function(b){
      return fetch('/api/hub/write', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: b})
        .then(function(r){ return okJson(r); })
        .then(function(j){
          done();
          // a merge's result can include other people's fields, so let the feed bring the full record
          if (op !== 'merge' && j && typeof j.version === 'number' && j.version > (ver[path] || 0)) ver[path] = j.version;
          setTimeout(poll, 300);
        }, function(e){
          done();
          say("Couldn't save: " + ((e && e.message) || 'try again'));
          return reload(parent);
        });
    });
    return Promise.resolve();
  }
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
    upload: function(file, opts){
      if (GUEST) return Promise.reject(new Error(GUEST.words.viewOnly));
      var money = opts && typeof opts.money === 'boolean' ? opts.money
        : !!document.querySelector('#modal #i-save, #modal #e-save, #modal #co-save, #modal #d-save, #modal #b-save')
          || /^(co|contract)$/.test((document.querySelector('#modal #x-type') || {}).value || '')   // change-order and contract documents
          || /^(invoices|estimates|jobcost|budget|draws|changes|changeOrders)$/.test((document.querySelector('.tab[aria-selected="true"]') || {dataset:{}}).dataset.tab || '');
      return ubPrep(file).then(function(p){
        return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({name: p.name, type: p.type, size: p.blob.size, money: money})})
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
