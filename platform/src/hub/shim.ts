// Stands in for the artifact runtime (window.claude.use) so the Projects page runs unchanged on
// the website. Reads come from /api/hub/read, saves go to /api/hub/write (the database decides
// who may change what and keeps the previous version), uploads go straight to storage, and every
// ~10 seconds the page asks /api/hub/changes for what other people changed, then refreshes the
// screens that show it, so everyone sees the same thing.
import { PREP_JS } from "@/lib/file-types";
import { OFFLINE_CORE_JS } from "./offline-core";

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
${OFFLINE_CORE_JS}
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
  // Pictures with no link yet (owner 2026-12-17, photos not showing): drawing them as /_blob/<id>?s=t sent one request
  // per picture at the same moment (~200 on a Photos tab) and the host queued them until they timed out. Instead the
  // picture is drawn as an empty placeholder named after its id, the ids are asked for in ONE request
  // (/api/hub/links, same rules as /_blob), and the pictures are filled in when it answers. Anything still without a
  // link then goes through /_blob a few at a time. A picture whose link fails to load (expired, a slow network) is asked
  // for once more the same way. Guests (no SCOPE) keep /_blob, also a few at a time.
  var lkPh = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#ub-';
  var lkWant = {}, lkWantT = null, lkAsked = {}, lkSlow = [], lkSlowT = null, lkRetried = {}, lkVia = {};   // lkVia: ids sent through /_blob already (redrawn the same way, from the browser's cache)
  function lkFill(id, src){
    var imgs = document.querySelectorAll('img[src="' + lkPh + id + '"]');
    for (var i = 0; i < imgs.length; i++) imgs[i].src = src;
  }
  function lkSlowAdd(id){ if (lkSlow.indexOf(id) >= 0) return; lkSlow.push(id); if (!lkSlowT) lkSlowT = setTimeout(lkSlowNext, 0); }
  function lkSlowNext(){   // 6 /_blob pictures every 400 ms, never all at once
    lkSlowT = null;
    lkSlow.splice(0, 6).forEach(function(id){ lkVia[id] = 1; lkFill(id, '/_blob/' + id + '?s=t'); });
    if (lkSlow.length) lkSlowT = setTimeout(lkSlowNext, 400);
  }
  function lkAsk(){
    lkWantT = null;
    var ids = Object.keys(lkWant).slice(0, 1000); ids.forEach(function(id){ delete lkWant[id]; lkAsked[id] = 1; });
    if (Object.keys(lkWant).length) lkWantT = setTimeout(lkAsk, 0);
    if (!ids.length) return;
    // bounded (R4-07): the request gives up after 10 s; a stalled, failed, malformed or unexpected answer still ends
    // with every id either filled from a good link or handed to /_blob (a few at a time). Nothing stays pending.
    var done = false, ac = typeof AbortController === 'function' ? new AbortController() : null;
    var finish = function(m){
      if (done) return; done = true; clearTimeout(tm);
      var good = {};
      ids.forEach(function(id){ var l = m && Object.prototype.hasOwnProperty.call(m, id) && typeof m[id] === 'string' && /^https?:\\/\\//.test(m[id]) ? m[id] : ''; if (l) good[id] = l; });
      try { linksAdd(good); } catch (e) {}
      ids.forEach(function(id){ delete lkAsked[id]; if (good[id]) lkFill(id, good[id]); else lkSlowAdd(id); });
    };
    var tm = setTimeout(function(){ if (ac) try { ac.abort(); } catch (e) {} finish(null); }, 10000);
    try {
      fetch('/api/hub/links', {method:'POST', credentials:'same-origin', cache:'no-store', headers:{'content-type':'application/json'}, body: JSON.stringify({ids: ids}), signal: ac ? ac.signal : undefined})
        .then(function(r){ return r && r.ok ? r.text() : null; })
        .then(function(t){
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
          var m = j && typeof j === 'object' && j.links && typeof j.links === 'object' && !Array.isArray(j.links) ? j.links : null;
          finish(m);
        })
        .catch(function(){ finish(null); });
    } catch (e) { finish(null); }
  }
  function lkWantId(id){
    if (!SCOPE) { lkSlowAdd(id); return; }
    if (lkAsked[id]) return;
    lkWant[id] = 1; if (!lkWantT) lkWantT = setTimeout(lkAsk, 0);
  }
  window.ubT = function(u){
    if (typeof u !== 'string' || !/^\\/_blob\\/[0-9a-f]{32}$/.test(u)) return u;
    var id = u.slice(7);
    if (LOCALF[id]) return LOCALF[id];   // a photo taken offline, still waiting on this device
    var l = linkOf(id);
    if (l) return l;
    if (lkVia[id]) return u + '?s=t';
    if (l === '') lkSlowAdd(id); else lkWantId(id);   // '': asked already, no link for this one: /_blob sends it (a few at a time)
    return lkPh + id;
  };
  // a picture that didn't load: its link expired or the request failed — ask once more for a fresh one
  document.addEventListener('error', function(e){
    var t = e.target; if (!t || t.tagName !== 'IMG') return;
    var s = t.getAttribute('src') || '', m = /\\/_blob\\/([0-9a-f]{32})\\?s=t$/.exec(s), id = m && m[1];
    if (!id) Object.keys(LINKS).some(function(k){ if (LINKS[k][0] && LINKS[k][0] === s) { id = k; return true; } return false; });
    if (!id || lkRetried[id]) return;
    lkRetried[id] = 1; delete LINKS[id]; delete lkVia[id];
    t.setAttribute('src', lkPh + id);
    setTimeout(function(){ lkWantId(id); }, 1500);
  }, true);

  // ---- the browser's copy of the lists (see the note in src/hub/shim.ts) ----
  var DAY = 864e5, KEEP = 14 * DAY, idbP = null;
  function idb(){
    if (!SCOPE || !window.indexedDB) return Promise.resolve(null);
    if (!idbP) idbP = new Promise(function(ok){
      try {
        // version 2 (speed step 2): + 'outbox', saves made with no signal (src/hub/offline-core.ts)
        var r = indexedDB.open('ub-hub', 2);
        r.onupgradeneeded = function(){ var d = r.result; if (!d.objectStoreNames.contains('cols')) d.createObjectStore('cols'); if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox'); };
        r.onsuccess = function(){ var d = r.result; d.onversionchange = function(){ d.close(); idbP = null; }; ok(d); }; r.onerror = function(){ ok(null); }; r.onblocked = function(){ ok(null); };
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
        ['cols', 'outbox'].forEach(function(n){   // waiting saves of another person / company / role / money setting are never sent: deleted
          if (!db.objectStoreNames.contains(n)) return;
          var s = db.transaction(n, 'readwrite').objectStore(n), c = s.openCursor();
          c.onsuccess = function(){ var x = c.result; if (!x) return; var k = String(x.key); if (k.indexOf(SCOPE + '|') !== 0 || !x.value || x.value.at < Date.now() - KEEP) x.delete(); x.continue(); };
        });
      } catch (e) {}
    });
  }
  if (SCOPE) setTimeout(cachePrune, 4000);
  // ---- saves made with no signal (speed step 2, owner OK 2026-12-11; docs/plans/offline-and-local-copy.md, DATA-MAP §8ao) ----
  // Staff only (guests and portals have no SCOPE, so nothing is kept). A save that isn't money waits here, in IndexedDB
  // 'outbox' (key <scope>|<time>-<n>), while there is no signal, and is sent in order when signal returns through
  // /api/hub/write with the version it was based on: the database still decides. Money (UBO.isMoney: the database's
  // own money rule + the project record + change-order amounts) is never kept: refused with "You're offline: money
  // changes need a connection". A photo or file taken offline (prepared first: GPS and camera data removed) waits with
  // a local id and is uploaded first; the waiting saves that mention it get the real id. Rules: src/hub/offline-core.ts.
  var OUT = [], outN = 0, LOCALF = {}, HELD = {}, FROMCOPY = {}, COPYWON = {}, netDown = false, flushing = false, asking = false;
  var outReady = !SCOPE ? Promise.resolve() : idb().then(function(db){
    if (!db || !db.objectStoreNames.contains('outbox')) return;
    return new Promise(function(ok){
      try {
        var q = db.transaction('outbox').objectStore('outbox').getAll(IDBKeyRange.bound(SCOPE + '|', SCOPE + '|\uffff'));
        q.onsuccess = function(){
          OUT = UBO.fresh(q.result || [], SCOPE, Date.now());
          OUT.forEach(function(e){ if (e.file) { if (e.blob) try { LOCALF[e.file.lid] = URL.createObjectURL(e.blob); } catch (x) {} } else if (!e.clock) holdPath(e.path); });
          ok();
        };
        q.onerror = function(){ ok(); };
      } catch (e) { ok(); }
    });
  }).catch(function(){});
  var OWS = {
    en: {money: 'You’re offline: money changes need a connection', offline: 'You’re offline: showing what this device kept',
         wait1: 'Offline: 1 change waiting to send', waitN: 'Offline: {n} changes waiting to send', send1: 'Sending 1 change…', sendN: 'Sending {n} changes…',
         decide: 'A change made offline needs your choice', title: 'This changed while you were offline',
         body: 'Someone changed the same thing while you had no signal. Their version is on the screen now; yours has not been saved.',
         theirs: 'Theirs', yours: 'Yours', empty: '(empty)', deleted: '(deleted)', mine: 'Keep mine', keep: 'Take theirs',
         gone: 'Someone deleted this while you were offline. Your change was not saved.', failed: 'A change made offline couldn’t be saved:',
         fileFailed: 'A photo or file taken offline couldn’t be uploaded:', clockSaved: 'Saved on this phone — will send when you have signal',
         clockFailed: 'A clock tap made offline couldn’t be recorded:', signOut: '{n} change(s) made offline haven’t been sent yet. Signing out deletes them. Sign out anyway?'},
    es: {money: 'Sin conexión: los cambios de dinero necesitan conexión', offline: 'Sin conexión: se muestra lo que guardó este dispositivo',
         wait1: 'Sin conexión: 1 cambio por enviar', waitN: 'Sin conexión: {n} cambios por enviar', send1: 'Enviando 1 cambio…', sendN: 'Enviando {n} cambios…',
         decide: 'Un cambio hecho sin conexión necesita su decisión', title: 'Esto cambió mientras estaba sin conexión',
         body: 'Otra persona cambió lo mismo mientras usted no tenía señal. Su versión ya está en la pantalla; la suya todavía no se guardó.',
         theirs: 'De ellos', yours: 'Suyo', empty: '(vacío)', deleted: '(borrado)', mine: 'Quedarme con el mío', keep: 'Tomar el de ellos',
         gone: 'Otra persona borró esto mientras estaba sin conexión. Su cambio no se guardó.', failed: 'Un cambio hecho sin conexión no se pudo guardar:',
         fileFailed: 'Una foto o archivo tomado sin conexión no se pudo subir:', clockSaved: 'Guardado en este teléfono — se enviará cuando tenga señal',
         clockFailed: 'Una marca de reloj hecha sin conexión no se pudo registrar:', signOut: '{n} cambio(s) hecho(s) sin conexión todavía no se enviaron. Al cerrar sesión se borran. ¿Cerrar sesión de todos modos?'}
  };
  function OW(){ return OWS[window.UB_LANG === 'es' ? 'es' : 'en']; }
  function online(){ return navigator.onLine !== false && !netDown; }
  function isNet(e){ return !!e && e.name === 'TypeError'; }   // fetch's own failure: no answer at all (offline, cut off)
  function holdPath(path){ if (!HELD[path]) { HELD[path] = 1; busy[path] = (busy[path] || 0) + 1; } }   // the live feed waits for it
  function freePath(path){ if (HELD[path] && !queued(path)) { delete HELD[path]; saveDone(path); } }
  function queued(path){ return OUT.some(function(x){ return !x.file && !x.clock && x.path === path; }); }
  function outKey(e){ return SCOPE + '|' + e.id; }
  function outDb(fn){ return idb().then(function(db){ if (db && db.objectStoreNames.contains('outbox')) try { fn(db.transaction('outbox', 'readwrite').objectStore('outbox')); } catch (x) {} }); }
  function outPut(e){ var k = outKey(e); return outDb(function(s){ s.put(e, k); }); }
  function outDelKey(k){ return outDb(function(s){ s.delete(k); }); }
  function outDel(e){ var i = OUT.indexOf(e); if (i >= 0) OUT.splice(i, 1); outDelKey(outKey(e)); if (!e.file && !e.clock) freePath(e.path); paintNet(); }
  function enqueue(e){
    e.s = SCOPE; e.at = Date.now(); e.id = String(Date.now()).padStart(15, '0') + '-' + String(++outN).padStart(5, '0');
    var mine = function(){ return OUT.filter(function(x){ return !x.file && !x.clock && x.path === e.path; })[0]; };
    var alone = !!(e.file || e.clock), prev = alone ? null : mine(), prevKey = prev ? outKey(prev) : null;
    UBO.add(OUT, e);
    var now = alone ? e : mine();
    if (prevKey) outDelKey(prevKey);
    if (now) { outPut(now); if (!alone) holdPath(now.path); } else freePath(e.path);
    paintNet();
  }
  // the device's waiting saves on top of a list (from the server or the device copy)
  function overlay(parent, m){
    OUT.forEach(function(e){ if (e.file || e.clock) return; var i = e.path.lastIndexOf('/'); if (e.path.slice(0, i) !== parent) return; var id = e.path.slice(i + 1); if (e.op === 'delete') delete m[id]; else m[id] = clone(e.want); });
    return m;
  }
  function flush(){
    if (!SCOPE || flushing || asking || !OUT.length || navigator.onLine === false) return Promise.resolve();
    flushing = true; paintNet();
    var step = function(){ var e = OUT[0]; if (!e || asking) return; return (e.file ? upQueued(e) : e.clock ? sendClock(e) : sendQueued(e, 0)).then(function(r){ if (r !== 'stop') return step(); }); };
    return outReady.then(step).catch(function(){}).then(function(){ flushing = false; paintNet(); });
  }
  function serverRec(parent, id){
    return fetchCol(parent).then(function(rows){ netDown = false; var o = {exists: false}; rows.forEach(function(x){ if (x.id === id) o = {exists: true, data: x.data, v: x.v}; }); return o; });
  }
  function sendQueued(e, n){
    var i = e.path.lastIndexOf('/'), parent = e.path.slice(0, i);
    return serverRec(parent, e.path.slice(i + 1)).then(function(sv){ return act(e, e.force ? UBO.keepMine(e, sv) : UBO.decide(e, sv), sv, n); },
      function(x){ if (isNet(x)) { netDown = true; return 'stop'; } outDel(e); say(OW().failed + ' ' + ((x && x.message) || '')); return reload(parent); });
  }
  function act(e, d, sv, n){
    var i = e.path.lastIndexOf('/'), parent = e.path.slice(0, i), id = e.path.slice(i + 1);
    if (d.action === 'drop') { outDel(e); return Promise.resolve(); }
    if (d.action === 'gone') { outDel(e); say(OW().gone); return reload(parent); }
    if (d.action === 'conflict') { ask(e, d); return Promise.resolve('stop'); }
    var b = {path: e.path, op: d.op, data: d.data === undefined ? null : d.data}; if (typeof d.base === 'number') b.base = d.base;
    return fetch('/api/hub/write', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify(b)})
      .then(function(r){ return okJson(r); })
      .then(function(j){
        netDown = false; outDel(e);
        if (d.op !== 'merge' && j && typeof j.version === 'number' && j.version > (ver[e.path] || 0)) ver[e.path] = j.version;
        if (d.op === 'delete') delete rv[e.path];
        else if (j && typeof j.version === 'number' && (d.op === 'set' || typeof d.base === 'number')) rv[e.path] = j.version;
        if (d.op === 'set') applyLocal(parent, id, d.data);
        setTimeout(poll, 300);
      }, function(x){
        if (isNet(x)) { netDown = true; return 'stop'; }
        if (x && x.status === 409 && n < 3) { e.force = false; return sendQueued(e, n + 1); }   // changed again: compare again (and ask again)
        outDel(e); say(OW().failed + ' ' + ((x && x.message) || '')); return reload(parent);
      });
  }
  // "This changed while you were offline": their version on the screen, both values, Keep mine / Take theirs
  function ask(e, d){
    var i = e.path.lastIndexOf('/'), parent = e.path.slice(0, i), id = e.path.slice(i + 1), w = OW();
    asking = true; paintNet();
    if (typeof d.tv === 'number') rv[e.path] = d.tv;
    applyLocal(parent, id, d.theirs);
    var shown = {}, fields = d.fields.length ? d.fields : Object.keys(pick(d.theirs, e.before));
    fields.forEach(function(k){ shown[k] = e.op === 'delete' ? w.deleted : (e.want || {})[k]; });
    conflictBox(fields, d.theirs, shown, function(){
      e.force = true; outPut(e); asking = false;
      applyLocal(parent, id, e.op === 'delete' ? undefined : Object.assign({}, d.theirs, e.isNew ? e.want : pick(e.want, e.before)));
      flush();
    }, {words: w, offline: true, onKeep: function(){ outDel(e); asking = false; flush(); }});
  }
  function upQueued(e){
    var f = e.file;
    if (!e.blob) { outDel(e); return Promise.resolve(); }
    return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({name: f.name, type: f.type, size: e.blob.size, money: false})})
      .then(function(r){ return okJson(r); })
      .then(function(j){
        return fetch(j.url, {method:'PUT', headers:{'content-type': f.type, 'x-upsert':'false'}, body: e.blob})
          .then(function(r){ if (!r.ok) { var x = new Error('the upload failed (' + r.status + ')'); x.status = r.status; throw x; }
            return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({done: j.id})}); })
          .then(function(r){ return r.ok ? j.id : bad(r); });
      })
      .then(function(rid){
        netDown = false;
        if (/^image\\/(jpeg|png|webp)$/.test(f.type)) thumbFor(rid, e.blob, false);
        UBO.relink(OUT, f.lid, rid); OUT.forEach(function(x){ if (!x.file && JSON.stringify(x.want || null).indexOf(rid) >= 0) outPut(x); });
        Object.keys(cols).forEach(function(p){ var t = JSON.stringify(cols[p]); if (t.indexOf(f.lid) >= 0) { cols[p] = JSON.parse(t.split(f.lid).join(rid)); cachePut(p); notify(p); } });
        var u = LOCALF[f.lid]; delete LOCALF[f.lid]; if (u) setTimeout(function(){ URL.revokeObjectURL(u); }, 60000);
        outDel(e);
      }, function(x){
        if (isNet(x)) { netDown = true; return 'stop'; }
        outDel(e); say(OW().fileFailed + ' ' + f.name + ((x && x.message) ? ' (' + x.message + ')' : ''));
      });
  }
  // ---- clock taps made with no signal (0054, owner OK 2026-12-12; plan decision 1, DATA-MAP §8ap) ----
  // The Hub's clock (src/hub/clock.ts) hands a tap here with the time it was made; it waits in the same outbox (same
  // scope, 14 days, sign-out wipe) and is sent in order through /api/time/offline → time_clock_offline, which records
  // that time (at most 12 hours old, never before the last clock-out, own shifts only, marked "Recorded offline").
  // A refusal is dropped and the person is told why; the clock is then repainted from the server's answer.
  // "now" (the phone's clock when sending) lets the server correct a phone clock that is set wrong (owner 2026-12-12).
  function clockSync(state, error){
    try { window.dispatchEvent(new CustomEvent('ub-clock:sync', {detail: {state: state || null, error: error || ''}})); } catch (x) {}
  }
  function clockTaps(){ return OUT.filter(function(x){ return !!x.clock; }); }
  function sendClock(e){
    var c = e.clock;
    if (!UBO.clockTap(c)) { outDel(e); return Promise.resolve(); }
    return fetch('/api/time/offline', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify(Object.assign({}, c, {now: new Date().toISOString()}))})
      .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ return {r: r, j: j || {}}; }); })
      .then(function(a){
        netDown = false;
        if (a.r.ok) { outDel(e); clockSync(a.j.state); return; }
        if (a.r.status >= 500 || a.r.status === 401) { var x = new Error(a.j.error || 'server'); x.name = 'Busy'; throw x; }   // try again later
        outDel(e); var msg = OW().clockFailed + ' ' + (a.j.error || '');
        say(msg); clockSync(a.j.state, msg);
      }, function(x){ netDown = true; throw x; })
      .catch(function(){ return 'stop'; });
  }
  function clockAdd(tap){
    if (!SCOPE || !UBO.clockTap(tap)) return false;
    enqueue({clock: tap}); say(OW().clockSaved);
    setTimeout(function(){ if (online()) flush(); }, 300);
    return true;
  }
  // the line at the bottom of the Hub: offline / waiting / sending, and the money message on money tabs
  var MONEY_TABS = /^(invoices|estimates|estimator|draws|changes|changeOrders|jobcost|budget|costbook)$/;
  function moneyTab(){ var t = (document.querySelector('.tab[aria-selected="true"]') || {dataset: {}}).dataset.tab || location.hash.slice(1); return MONEY_TABS.test(t || ''); }
  function paintNet(){
    if (!SCOPE || !document.body) return;
    var off = navigator.onLine === false || netDown, n = OUT.length, w = OW(), msg = '', money = off && moneyTab();
    if (money) msg = w.money;
    else if (off) msg = n ? (n === 1 ? w.wait1 : w.waitN.replace('{n}', n)) : w.offline;
    else if (n) msg = asking ? w.decide : (n === 1 ? w.send1 : w.sendN.replace('{n}', n));
    var el = document.getElementById('ub-net');
    if (!msg) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'ub-net'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
      el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:46;max-width:calc(100vw - 24px);box-sizing:border-box;padding:9px 16px;border-radius:999px;background:rgba(20,19,21,.95);color:#fff;border:1px solid rgba(255,255,255,.18);font:500 13.5px "IBM Plex Sans",system-ui,sans-serif;text-align:center;pointer-events:none;box-shadow:0 10px 30px rgba(0,0,0,.35)';
      document.body.appendChild(el);
    }
    el.setAttribute('data-state', money ? 'money' : off ? 'offline' : 'sending');
    el.style.borderColor = money ? '#f0b64a' : 'rgba(255,255,255,.18)';
    if (el.textContent !== msg) el.textContent = msg;
    el.hidden = false;
  }
  if (SCOPE) {
    addEventListener('online', function(){ netDown = false; paintNet(); startLive(); Object.keys(FROMCOPY).forEach(function(p){ delete FROMCOPY[p]; reload(p); }); flush(); });
    addEventListener('offline', paintNet);
    addEventListener('hashchange', paintNet);
    document.addEventListener('click', function(){ setTimeout(paintNet, 60); }, true);
    // every 15 s with a connection: send what waits, and read again the lists shown from the device copy (weak signal:
    // the browser can say "online" while requests fail, so there may never be an 'online' event)
    setInterval(function(){
      if (navigator.onLine === false) return;
      Object.keys(FROMCOPY).forEach(function(p){ fetchCol(p).then(function(){ delete FROMCOPY[p]; netDown = false; startLive(); reload(p); paintNet(); }, function(){}); });
      if (OUT.length && !asking) { netDown = false; flush(); }
    }, 15000);
    outReady.then(function(){ if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNet); else paintNet(); setTimeout(flush, 1500); });
    // signing out deletes the device copy, waiting saves too: ask first when some haven't been sent
    document.addEventListener('submit', function(ev){
      var f = ev.target; if (!f || !/\\/auth\\/signout$/.test(f.getAttribute('action') || '') || !OUT.length) return;
      if (!confirm(OW().signOut.replace('{n}', OUT.length))) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
    window.__ubOffline = {count: function(){ return OUT.length; }, flush: flush, ready: outReady, clock: clockAdd, clockTaps: clockTaps, clockState: UBO.clockState, waiting: function(){ return OUT.map(function(e){ return e.file ? {file: e.file.name} : e.clock ? {clock: e.clock.action, at: e.clock.at} : {path: e.path, op: e.op}; }); }};
  }

  try { if (ME && !localStorage.getItem('ubp-me')) localStorage.setItem('ubp-me', ME); } catch (e) {}
  function clone(v){ return v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)); }
  // the same value whatever the key order (the database returns keys sorted; the page keeps its own order); src/hub/offline-core.ts
  var canon = UBO.canon, same = UBO.same, isList = UBO.isList, merge3 = UBO.merge3, clash = UBO.clash, pick = UBO.pick;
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
      var given = false, copy = Promise.all([cacheGet(parent), outReady]).then(function(a){ return a[0]; });
      Promise.all([fetchCol(parent), outReady]).then(function(a){
        var rows = a[0]; netDown = false; delete FROMCOPY[parent];
        noteV(parent, rows);
        var m = overlay(parent, toMap(rows));   // this person's saves still waiting on the device stay on screen
        if (!cols[parent]) cols[parent] = m; else fresh(parent, m);
        cachePut(parent); startLive();
        if (!given) { given = true; ok(cols[parent]); }
      }, function(e){
        if (isNet(e)) netDown = true;
        if (given) { if (isNet(e)) { FROMCOPY[parent] = 1; paintNet(); } return; }   // already shown from the copy: read again when signal returns
        // no signal (speed step 2): wait for the device copy instead of failing the list; it is read again when signal returns
        copy.then(function(m){
          if (given) return;
          if (m && isNet(e)) { cols[parent] = overlay(parent, m); FROMCOPY[parent] = 1; COPYWON[parent] = 1; given = true; ok(cols[parent]); paintNet(); }
          else { given = true; delete loading[parent]; fail(e); }
        });
      });
      copy.then(function(m){ if (m && !given && !cols[parent]) { cols[parent] = overlay(parent, m); given = true; COPYWON[parent] = 1; ok(cols[parent]); } });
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
    load(parent).then(function(m){
      if (listeners.indexOf(l) < 0) return;
      cb(id === null ? colSnap(m) : docSnap(m, id));
      // the Hub speed timer (0054, src/hub/speedtimer.ts): when the first list reached the screen, and from where
      if (!window.__ubUsable) try { window.__ubUsable = {ms: performance.now(), copy: !!COPYWON[parent]}; } catch (x) {}
    }, function(e){ if (err) err(e); });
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
  // opts (speed step 2, a save made offline): {words, offline: true, onKeep}: "This changed while you were offline",
  // Keep mine / Take theirs, and no closing without a choice (the change waits on the device until then)
  function conflictBox(fields, theirs, mine, onMine, opts){
    var w = (opts && opts.words) || cw(), off = !!(opts && opts.offline), old = document.getElementById('ub-conflict'); if (old) old.remove();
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
    var esc = function(e){ if (e.key === 'Escape') { e.stopPropagation(); if (!off) close(); } };
    if (off) bg.setAttribute('data-offline', 'true');
    keep.onclick = function(){ close(); if (opts && opts.onKeep) opts.onKeep(); };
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
      .then(function(rows){ var m = overlay(parent, toMap(rows)), was = cols[parent];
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
    // speed step 2: money always saves live; anything else waits on the device with no signal (or behind earlier waiting saves)
    var money = UBO.isMoney(path, cur) || UBO.isMoney(path, op === 'merge' ? Object.assign({}, cur || {}, data || {}) : data);
    if (money && navigator.onLine === false) { say(OW().money); if (cols[parent]) notify(parent, id); paintNet(); return Promise.resolve(); }
    if (SCOPE && !money && (!online() || queued(path))) {
      var bo = op === 'set' && cur !== undefined && openAt ? baseAt(path, openAt) : null, wantO = op === 'merge' ? Object.assign({}, cur || {}, clone(data)) : clone(data);
      applyLocal(parent, id, op === 'delete' ? undefined : wantO);
      enqueue({path: path, op: op, data: op === 'delete' ? null : op === 'merge' ? clone(data) : clone(wantO), want: op === 'delete' ? undefined : wantO,
        before: clone(bo ? bo.v : cur), base: bo && typeof bo.ver === 'number' ? bo.ver : rv[path], isNew: cur === undefined});
      flush();
      return Promise.resolve();
    }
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
        if (isNet(e) && SCOPE) {   // no answer at all (speed step 2)
          netDown = true;
          if (UBO.isMoney(path, want) || UBO.isMoney(path, before)) { saveDone(path); applyLocal(parent, id, before); say(OW().money); paintNet(); return; }
          enqueue({path: path, op: op, data: d === undefined ? null : d, want: op === 'delete' ? undefined : want, before: clone(before), base: v, isNew: v === -1 || before === undefined});
          saveDone(path);
          return;
        }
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
      // speed step 2: with no signal a file that isn't money waits on this device (prepared first, so GPS and camera
      // data never stay either) under a local id, and is uploaded when signal returns; a money file needs a connection
      var later = function(p){
        var a = new Uint8Array(16); crypto.getRandomValues(a);
        var lid = Array.prototype.map.call(a, function(b){ return ('0' + b.toString(16)).slice(-2); }).join('');
        enqueue({file: {lid: lid, name: p.name, type: p.type, size: p.blob.size}, blob: p.blob});
        try { LOCALF[lid] = URL.createObjectURL(p.blob); } catch (e) {}
        flush();
        return {id: lid, url: '/_blob/' + lid, name: p.name, contentType: p.type, sizeBytes: p.blob.size};
      };
      if (SCOPE && navigator.onLine === false) {
        if (money || (opts && opts.office === true)) return Promise.reject(new Error(OW().money));
        return ubPrep(file).then(later);
      }
      return ubPrep(file).then(function(p){
        return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify(opts && opts.office === true ? {name: p.name, type: p.type, size: p.blob.size, money: true, office: true} : {name: p.name, type: p.type, size: p.blob.size, money: money})})
          .then(function(r){ return okJson(r); }, function(e){
            if (isNet(e) && SCOPE && !money && !(opts && opts.office === true)) { netDown = true; return {later: later(p)}; }
            throw e;
          })
          .then(function(j){
            if (j && j.later) return j.later;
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
      var w = OUT.filter(function(e){ return e.file && e.file.lid === id; })[0];   // still waiting on this device: never sent
      if (w) { outDel(w); var u = LOCALF[id]; delete LOCALF[id]; if (u) URL.revokeObjectURL(u); return Promise.resolve(); }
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
