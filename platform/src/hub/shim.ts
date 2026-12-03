// Stands in for the artifact runtime (window.claude.use) so the Projects page runs unchanged.
// Reads come from this site's copy (/api/hub/read). The copy is read-only: the artifact is
// still the master, so every save is refused with a plain message the page shows as a toast.
export const HUB_SHIM = `(function(){
  var cache = {};
  function load(path){
    if (!cache[path]) cache[path] = fetch('/api/hub/read?parent=' + encodeURIComponent(path), {credentials:'same-origin', cache:'no-store'})
      .then(function(r){
        if (r.status === 401) { location.href = '/login?next=%2Fhub'; throw new Error('Please sign in again'); }
        if (!r.ok) throw new Error('the server said ' + r.status);
        return r.json();
      });
    return cache[path];
  }
  function clone(v){ return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function snap(rows){ return {size: rows.length, empty: !rows.length, docs: rows.map(function(x){ return {id: x.id, exists: true, data: function(){ return clone(x.data); }}; })}; }
  function readOnly(){ return Promise.reject(new Error('this is a read-only copy. Make changes in the master Projects app for now')); }
  function collection(path){
    return {
      onSnapshot: function(cb, err){ load(path).then(function(rows){ cb(snap(rows)); }, function(e){ if (err) err(e); }); return function(){}; },
      get: function(){ return load(path).then(snap); },
      add: readOnly, doc: function(id){ return doc(path + '/' + id); }
    };
  }
  function doc(path){
    var i = path.lastIndexOf('/'), parent = path.slice(0, i), id = path.slice(i + 1);
    function one(rows){ var r = rows.filter(function(x){ return x.id === id; })[0]; return {id: id, exists: !!r, data: function(){ return r ? clone(r.data) : undefined; }}; }
    return {
      onSnapshot: function(cb, err){ load(parent).then(function(rows){ cb(one(rows)); }, function(e){ if (err) err(e); }); return function(){}; },
      get: function(){ return load(parent).then(one); },
      set: readOnly, update: readOnly, delete: readOnly
    };
  }
  var db = {collection: collection, doc: doc};
  var assets = {upload: readOnly, delete: readOnly};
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
