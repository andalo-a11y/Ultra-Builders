// Stands in for the artifact runtime (window.claude.use) so the Projects page runs unchanged on
// the website. Reads come from /api/hub/read, saves go to /api/hub/write (the database decides
// who may change what and keeps the previous version), uploads go straight to storage, and every
// ~10 seconds the page asks /api/hub/changes for what other people changed, then refreshes the
// screens that show it, so everyone sees the same thing.
export function hubShim(me: string) {
  return `(function(){
  var ME = ${JSON.stringify(me).replace(/</g, "\\u003c")};
  try { if (ME && !localStorage.getItem('ubp-me')) localStorage.setItem('ubp-me', ME); } catch (e) {}
  function clone(v){ return v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)); }
  function same(a, b){ return JSON.stringify(a) === JSON.stringify(b); }
  function bad(r){
    if (r.status === 401 || r.redirected && /\\/login/.test(r.url)) { location.href = '/login?next=%2Fhub'; return Promise.reject(new Error('Please sign in again')); }
    return r.json().catch(function(){ return {}; }).then(function(j){ var e = new Error(j.error || ('the server said ' + r.status)); if (j.code) e.code = j.code; throw e; });
  }

  // ---- local copy of each collection the page has opened: parent -> {id: data} ----
  var cols = {}, loading = {}, listeners = [];   // listeners: {parent, id|null, cb}
  // Collections asked for in the same moment go to the server as one request (the page opens
  // ~15 at once when a project screen loads).
  var queue = [], queueT = null;
  function fetchMany(){
    var batch = queue; queue = []; queueT = null;
    var parents = batch.map(function(q){ return q.parent; });
    fetch('/api/hub/read?parents=' + parents.map(encodeURIComponent).join('%7C'), {credentials:'same-origin', cache:'no-store'})
      .then(function(r){ return r.ok ? r.json() : bad(r); })
      .then(function(all){ batch.forEach(function(q){ q.ok(all[q.parent] || []); }); }, function(e){ batch.forEach(function(q){ q.fail(e); }); });
  }
  function fetchCol(parent){
    return new Promise(function(ok, fail){
      queue.push({parent: parent, ok: ok, fail: fail});
      if (queue.length >= 40) { clearTimeout(queueT); fetchMany(); } else if (!queueT) queueT = setTimeout(fetchMany, 15);
    });
  }
  function load(parent){
    if (cols[parent]) return Promise.resolve(cols[parent]);
    if (!loading[parent]) loading[parent] = fetchCol(parent)
      .then(function(rows){ var m = {}; rows.forEach(function(x){ m[x.id] = x.data; }); if (!cols[parent]) cols[parent] = m; startLive(); return cols[parent]; })
      .catch(function(e){ delete loading[parent]; throw e; });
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
    var l = {parent: parent, id: id, cb: cb}; listeners.push(l);
    load(parent).then(function(m){ if (listeners.indexOf(l) >= 0) cb(id === null ? colSnap(m) : docSnap(m, id)); }, function(e){ if (err) err(e); });
    return function(){ var i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
  }
  function applyLocal(parent, id, data, quiet){   // data undefined = deleted; quiet = update the copy, don't redraw
    var m = cols[parent]; if (!m) return;
    if (data === undefined ? !(id in m) : same(m[id], data)) return;
    if (data === undefined) delete m[id]; else m[id] = data;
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
      .then(function(rows){ var m = {}; rows.forEach(function(x){ m[x.id] = x.data; }); cols[parent] = m; notify(parent); })
      .catch(function(){});
  }
  addEventListener('beforeunload', function(e){ if (Object.keys(busy).length) { e.preventDefault(); e.returnValue = ''; } });

  // ---- saving ----
  function save(path, op, data){
    var i = path.lastIndexOf('/'), parent = path.slice(0, i), id = path.slice(i + 1);
    var body = JSON.stringify({path: path, op: op, data: data === undefined ? null : clone(data)});
    var cur = cols[parent] ? cols[parent][id] : undefined;
    applyLocal(parent, id, op === 'delete' ? undefined : op === 'merge' ? Object.assign({}, cur || {}, clone(data)) : clone(data));
    busy[path] = (busy[path] || 0) + 1;
    var done = function(){ if (!--busy[path]) delete busy[path]; };
    chain[path] = (chain[path] || Promise.resolve()).then(function(){
      return fetch('/api/hub/write', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: body})
        .then(function(r){ return r.ok ? r.json() : bad(r); })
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
      get: function(){ return load(parent).then(colSnap); },
      add: function(data){ var id = newId(); return save(parent + '/' + id, 'set', data).then(function(){ return doc(parent + '/' + id); }); },
      doc: function(id){ return doc(parent + '/' + (id || newId())); }
    };
  }
  function doc(path){
    var i = path.lastIndexOf('/'), parent = path.slice(0, i), id = path.slice(i + 1);
    return {
      id: id,
      onSnapshot: function(cb, err){ return listen(parent, id, cb, err); },
      get: function(){ return load(parent).then(function(m){ return docSnap(m, id); }); },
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
    fetch('/api/hub/changes?after=' + cursor, {credentials:'same-origin', cache:'no-store'})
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
    fetch('/api/hub/changes?after=-1', {credentials:'same-origin', cache:'no-store'})
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(j){ if (!j) return; cursor = j.head; timer = setInterval(function(){ if (!document.hidden) poll(); }, 10000); });
    document.addEventListener('visibilitychange', function(){ if (!document.hidden) poll(); });
    addEventListener('focus', poll);
  }

  var db = {collection: collection, doc: doc};

  // ---- files ----
  var assets = {
    upload: function(file){
      var type = file.type || 'application/octet-stream';
      return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({name: file.name || 'file', type: type, size: file.size})})
        .then(function(r){ return r.ok ? r.json() : bad(r); })
        .then(function(j){
          return fetch(j.url, {method:'PUT', headers:{'content-type': type, 'x-upsert':'false'}, body: file})
            .then(function(r){ if (!r.ok) throw new Error('the upload failed (' + r.status + ')'); })
            .then(function(){ return fetch('/api/hub/upload', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({done: j.id})}); })
            .then(function(r){ return r.ok ? {id: j.id, url: '/_blob/' + j.id, contentType: type, sizeBytes: file.size} : bad(r); });
        });
    },
    delete: function(id){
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
