// The project Journal (owner OK 2026-12-23; plan docs/plans/project-journal.md; migration 0059; DATA-MAP §8ag).
//  - Staff: the first choice in the Daily Log tab. Every day with photos, hours, passed inspections, deliveries or
//    finished punch items is there on its own, as Day / Week / Month. Owner / admin / office press Approve and the client
//    sees that day: exactly the text and photos on the screen. "Don't share", "Take back", and an Undo after each.
//  - Portals: the same three views in the Journal (Updates) screen, approved days only.
// One renderer for both: journal({staff, load, …}) draws into its own element, so the Hub's redraws never touch it (a
// half-typed text stays). Both pages load it through src/hub/dailylog.ts, which owns the two tabs.
// No HTML from strings in the browser: createElement / textContent only (security scan check 11).
// Motion (docs/design/MOTION.md): colour, opacity and press feedback only, with the motion tokens.
export const JOURNAL_STYLE = `
.jn{display:flex;flex-direction:column;gap:12px;color:#fff;min-width:0}
.jn button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.jn button:focus-visible,.jn-view button:focus-visible{outline:2px solid #8ab8ff;outline-offset:2px}
.jn-card{background:rgba(20,19,22,.96);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:14px;min-width:0}
.jn-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.jn-row .sp{margin-left:auto}
.jn h3{margin:0;font-size:18px;font-weight:700;line-height:1.25}.jn .mut{color:rgba(255,255,255,.75);font-size:13px;margin:0}
.jn-seg{display:inline-flex;border:1px solid rgba(255,255,255,.2);border-radius:999px;padding:3px;background:rgba(20,19,22,.96)}
.jn-seg button{border:0;background:none;border-radius:999px;padding:0 16px;min-height:44px;transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.jn-seg button[aria-pressed="true"]{background:#f4f1ea;color:#161616;font-weight:650}
.jn .jn-b{border:1px solid rgba(255,255,255,.25);background:#2a2930;border-radius:999px;padding:0 18px;min-height:44px;font-weight:600;transition:transform var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1)),background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.jn .jn-b:active{transform:scale(.97)}.jn .jn-b.go{background:#5ee69a;border-color:#5ee69a;color:#0e1a13;font-weight:700}
.jn .jn-b:disabled{opacity:.4;cursor:default;transform:none}.jn .jn-b.nav{width:44px;padding:0;font-size:20px;line-height:1;flex:none}
.jn-chip{font-size:12px;font-weight:700;padding:4px 11px;border-radius:999px;background:#3a3320;color:#ffd77a;white-space:nowrap}
.jn-chip.shared{background:#15301F;color:#9be3b8}.jn-chip.held{background:#2a2930;color:rgba(255,255,255,.85)}
.jn-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:7px}.jn-dow{text-align:center;font-size:12px;color:rgba(255,255,255,.75)}
.jn .jn-d{position:relative;aspect-ratio:1/.8;border:1px solid rgba(255,255,255,.14);border-radius:12px;background:#1b1a1e;overflow:hidden;padding:0;min-width:0;width:100%}
.jn-d.none{opacity:.5}.jn-d img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.jn-d b{position:absolute;left:5px;top:5px;background:rgba(10,10,12,.82);border-radius:8px;padding:0 7px;font-size:12.5px;line-height:22px}
.jn-d i{position:absolute;right:6px;bottom:6px;width:12px;height:12px;border-radius:50%;background:#ffc95c;border:2px solid #111}
.jn-d i.shared{background:#5ee69a}.jn-d i.held{background:#8d8c93}
.jn-d .w{position:absolute;inset:0;display:grid;place-items:center;font-size:12px;color:rgba(255,255,255,.8);padding:22px 4px 4px}
.jn .jn-w{display:grid;grid-template-columns:132px minmax(0,1fr) auto;gap:14px;align-items:center;width:100%;text-align:left;background:none;border:0;border-top:1px solid rgba(255,255,255,.12);padding:12px 0}
.jn .jn-w:first-child{border-top:0}.jn-w .t{aspect-ratio:4/3;border-radius:11px;overflow:hidden;background:#242329;display:grid;place-items:center;font-size:12px;color:rgba(255,255,255,.75)}
.jn-w .t img,.jn-hero img,.jn-ph img{width:100%;height:100%;object-fit:cover;display:block}.jn-w b,.jn-w span{overflow-wrap:anywhere}
.jn-strip{display:flex;gap:6px;overflow-x:auto;padding-bottom:10px}.jn-strip .jn-ph{width:64px;flex:none}
.jn .jn-hero{border:0;padding:0;background:#000;border-radius:14px;overflow:hidden;aspect-ratio:16/9;width:100%;display:block}
.jn-say{font-size:18px;line-height:1.5;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.jn textarea{width:100%;min-height:96px;background:#141316;color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:10px;padding:11px 12px;font:inherit;font-size:16px;line-height:1.5;resize:vertical}
.jn-phs{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.jn-ph{position:relative;aspect-ratio:1/1;border-radius:11px;overflow:hidden;background:#242329;min-width:0}
.jn .jn-ph .o{position:absolute;inset:0;width:100%;height:100%;border:0;padding:0;background:none}
.jn-ph.off img{opacity:.28}
.jn .jn-ph .k{position:absolute;right:0;top:0;width:44px;height:44px;border:0;background:none;padding:0;display:grid;place-items:center}
.jn-ph .k span{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:14px;font-weight:800;background:#5ee69a;color:#0e1a13;box-shadow:0 1px 5px rgba(0,0,0,.6)}
.jn-ph.off .k span{background:rgba(20,19,22,.9);color:#fff;border:2px solid #fff}
.jn-team{border-style:dashed}.jn-team dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:7px 16px;margin:0;font-size:14px}
.jn-team dt{color:rgba(255,255,255,.75)}.jn-team dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
.jn-two{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:12px;align-items:start}
.jn-err{background:#4a1717;color:#ffd0d0;border-radius:10px;padding:10px 12px;font-size:13.5px}
.jn-view{border:0;padding:0;margin:0;max-width:none;max-height:none;width:100vw;height:100vh;height:100dvh;background:rgba(8,8,10,.97);color:#fff}
.jn-view[open]{display:flex;flex-direction:column}
.jn-view .im{flex:1;min-height:0;display:grid;place-items:center;padding:8px}.jn-view .im img{max-width:100%;max-height:100%;object-fit:contain;min-height:0}
.jn-view .bar{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;padding:10px 12px calc(14px + env(safe-area-inset-bottom,0px))}
.jn-view button{min-width:48px;min-height:48px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:#2a2930;color:#fff;font:inherit;font-weight:600;padding:0 16px;cursor:pointer}
.jn-view button:disabled{opacity:.35}
@media (max-width:900px){.jn-two{grid-template-columns:minmax(0,1fr)}}
@media (max-width:700px){.jn-card{padding:12px}.jn-cal{gap:4px}.jn .jn-d{aspect-ratio:1/1.05;border-radius:9px}.jn-d b{left:3px;top:3px;padding:0 5px;font-size:11.5px;line-height:19px}
  .jn-d .w{font-size:0}.jn-d .w::after{content:"";width:7px;height:7px;border-radius:50%;background:#c9c8cd}
  .jn .jn-w{grid-template-columns:92px minmax(0,1fr)}.jn-w .jn-chip{grid-column:2;justify-self:start}.jn-hero{aspect-ratio:4/3!important}
  .jn-phs{grid-template-columns:repeat(3,minmax(0,1fr))}.jn-acts .jn-b{flex:1 1 40%}.jn-say{font-size:17px}.jn-seg{display:flex;width:100%}.jn-seg button{flex:1;padding:0 8px}}
@media (prefers-reduced-motion:reduce){.jn .jn-b,.jn-seg button{transition:none}.jn .jn-b:active{transform:none}}
`;

// Needs the shared helpers of src/hub/dailylog.ts (COMMON) in the same scope.
export const JOURNAL_CORE = `
var J = function(k, v){ var key = "hub.jn." + k, s = window.UBL ? window.UBL(key, v) : key; return s === key ? k : String(s); };
function journal(o){
  var root = mk("div", "jn"), s = {pid:null, view:"month", day:"", at:0, key:"", d:null, err:"", busy:"", ed:{}, editing:"", team:{}, first:true, seq:0};
  function keep(){ try { sessionStorage.setItem("ub-jn:" + s.pid, JSON.stringify({v:s.view, d:s.day})); } catch(e){} }
  function range(){ var d = pd(s.day), a, b;
    if (s.view === "day") return [s.day, s.day];
    if (s.view === "week"){ a = addDays(s.day, -d.getDay()); return [a, addDays(a, 6)]; }
    a = new Date(d.getFullYear(), d.getMonth(), 1); b = new Date(d.getFullYear(), d.getMonth() + 1, 0); return [iso(a), iso(b)]; }
  function load(quiet){
    var r = range(), pid = s.pid, key = pid + r.join("|"), n = ++s.seq;
    if (s.key !== key){ s.d = null; s.key = key; } if (!quiet) render();
    o.load(pid, r[0], r[1], function(err, d){
      if (n !== s.seq || s.pid !== pid || s.key !== key) return;
      s.at = Date.now();
      if (err === "off"){ if (o.off) o.off(); return; }
      if (err){ s.err = err; s.lost = true; render(); return; }
      if (s.lost){ s.lost = false; s.err = ""; s.d = null; }   /* only a loading error goes away on its own; "look again" stays until the next press */
      if (s.first){ s.first = false; if (!d.days.length && d.last && d.last < r[0]){ s.day = d.last; load(); return; } }
      var was = JSON.stringify(s.d); s.d = d;
      if (was !== JSON.stringify(d) && !(root.contains(document.activeElement) && document.activeElement.tagName === "TEXTAREA")) render();
    });
  }
  function go(day, view){ s.day = day; if (view) s.view = view; s.editing = ""; s.err = ""; keep(); load(); }
  function rec(day){ var l = s.d ? s.d.days : []; for (var i = 0; i < l.length; i++) if (l[i].day === day) return l[i]; return null; }
  /* a shared day shows what the client has; typed or unticked changes show only while it is being changed */
  function ed(x){ return x.shared && s.editing !== x.day ? {} : s.ed[x.day] || {}; }
  function bodyOf(x){ var e = ed(x); return e.body != null ? e.body : x.shared ? x.shared.body : x.text; }
  function idsOf(x){ var e = ed(x), all = x.photos || [], l = e.ids || (x.shared ? x.shared.photos : all.slice(0, 12));
    return s.editing === x.day && s.view === "day" ? l.filter(function(id){ return all.indexOf(id) >= 0; }) : l; }   /* a photo since moved to another day can't be shared with this one */
  function pic(id){ var i = mk("img"), u = "/_blob/" + id; i.alt = ""; i.loading = "lazy"; i.decoding = "async"; i.src = window.ubT ? window.ubT(u) : u; return i; }
  function btn(t, cls, fn){ var b = mk("button", "jn-b" + (cls ? " " + cls : ""), t); b.type = "button"; if (fn) b.addEventListener("click", fn); return b; }
  function dayName(d){ try { return pd(d).toLocaleDateString(LOC(), {weekday:"long", month:"long", day:"numeric"}); } catch(e){ return d; } }
  function chip(x){ var k = x.state === "waiting" && s.d && x.day === s.d.today ? "today" : x.state; return mk("span", "jn-chip " + x.state, J("st." + k)); }
  function weather(w){ return !w || !w.cond ? "" : w.hi == null ? String(w.cond) : J("weather", {cond:w.cond, hi:w.hi}); }
  function photosN(n){ return n === 1 ? J("photo1") : J("photosN", {n:n}); }

  /* ---- approving ---- */
  function say(m, undo){ if (window.__ubToast) window.__ubToast(m, undo); else toast(m); }
  function act(body, done){
    if (s.busy) return; s.busy = "1"; s.err = ""; render();
    o.post(body).then(function(res){ s.busy = ""; s.team = {}; done(res); load(true); render(); },
      function(e){ s.busy = ""; s.err = e && e.code === "conflict" ? J("conflict") : errMsg(e); if (window.__ubBuzz) window.__ubBuzz("bad"); load(true); render(); });
  }
  function errMsg(e){ return e && (e.code === "bad" || e.code === "denied") && e.message ? e.message : J("failed"); }
  function out(x){ return {day:x.day, body:bodyOf(x), photos:idsOf(x), count:x.count || 0, replaces:x.id || null}; }
  function mark(day, state, id, what){ var x = rec(day); if (!x) return; if (state !== "shared") delete s.ed[day]; x.state = state; x.id = id; if (what) x.shared = {body:what.body, photos:what.photos, more:0}; else delete x.shared;
    if (s.d.waiting) s.d.waiting = s.d.waiting.filter(function(d){ return d !== day; }); }
  function share(list){
    var pid = s.pid, days = list.map(out), again = list.some(function(x){ return x.shared; });
    act({op:"share", project:pid, days:days}, function(res){
      if (window.__ubBuzz) window.__ubBuzz();
      (res || []).forEach(function(r, i){ mark(r.day, "shared", r.id, days[i]); delete s.ed[r.day]; }); s.editing = "";
      say(days.length > 1 ? J("sharedN", {n:days.length}) : J("shared1"), again || days.length > 1 ? null : function(){ hide(pid, res[0].day, res[0].id, false, J("hidden")); });
    });
  }
  function hide(pid, day, id, hold, msg, undo){
    act({op:"unshare", project:pid, day:day, replaces:id || null, hold:hold}, function(res){
      if (window.__ubBuzz) window.__ubBuzz("back");
      mark(day, hold ? "held" : "waiting", res && res.id); say(msg, undo ? function(){ undo(res && res.id); } : null); });
  }

  /* ---- one photo, large (to check it before a client sees it) ---- */
  function view(ids, i, x){
    var from = document.activeElement, d = mk("dialog", "jn-view"), im = mk("div", "im"), bar = mk("div", "bar"), pv = mk("button", null, "‹"), nx = mk("button", null, "›"), cl = mk("button", null, J("close")), n = mk("span", "mut"), tg = x ? mk("button") : null;
    pv.setAttribute("aria-label", J("prevPhoto")); nx.setAttribute("aria-label", J("nextPhoto")); d.setAttribute("aria-label", J("photo"));
    function show(){ clear(im); var p = mk("img"); p.alt = J("photoOf", {a:i + 1, b:ids.length}); p.src = "/_blob/" + ids[i]; im.appendChild(p); n.textContent = (i + 1) + " / " + ids.length; pv.disabled = i === 0; nx.disabled = i === ids.length - 1;
      if (tg) tg.textContent = idsOf(x).indexOf(ids[i]) >= 0 ? J("leaveOut") : J("putIn"); }
    function step(k){ if (ids[i + k]){ i += k; show(); } }
    pv.addEventListener("click", function(){ step(-1); }); nx.addEventListener("click", function(){ step(1); }); cl.addEventListener("click", function(){ d.close(); });
    if (tg) tg.addEventListener("click", function(){ toggle(x, ids[i]); show(); });
    d.addEventListener("keydown", function(e){ if (e.key === "ArrowLeft") step(-1); else if (e.key === "ArrowRight") step(1); });
    var x0 = null; im.addEventListener("touchstart", function(e){ x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, {passive:true});
    im.addEventListener("touchend", function(e){ if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); }, {passive:true});
    d.addEventListener("close", function(){ d.remove(); if (x) render(); else if (from && from.focus) from.focus({preventScroll:true}); });
    [pv, n, nx, tg, cl].forEach(function(e){ if (!e) return; if (e.tagName === "BUTTON") e.type = "button"; bar.appendChild(e); });
    d.appendChild(im); d.appendChild(bar); document.body.appendChild(d); show(); d.showModal();
  }
  function toggle(x, id){
    var l = idsOf(x).slice(), i = l.indexOf(id);
    if (i >= 0) l.splice(i, 1); else if (l.length >= 12){ toast(J("max12")); return false; } else { l.push(id); var all = x.photos || []; l.sort(function(a, b){ return all.indexOf(a) - all.indexOf(b); }); }
    (s.ed[x.day] = s.ed[x.day] || {}).ids = l; return true;
  }
  function tile(x, id, ids, pick, big){
    var w = mk("div", "jn-ph"), op = mk("button", "o"), on = idsOf(x).indexOf(id) >= 0; op.type = "button"; op.setAttribute("aria-label", J("open"));
    op.addEventListener("click", function(){ view(ids, ids.indexOf(id), pick ? x : null); }); w.appendChild(pic(id)); w.appendChild(op);
    if (pick){ var k = mk("button", "k"), m = mk("span", null, on ? "✓" : ""); k.type = "button"; if (!on) w.classList.add("off");
      k.setAttribute("aria-pressed", String(on)); k.setAttribute("aria-label", J("inShare")); k.appendChild(m);
      k.addEventListener("click", function(){ if (!toggle(x, id)) return; on = !on; w.classList.toggle("off", !on); m.textContent = on ? "✓" : ""; k.setAttribute("aria-pressed", String(on)); }); w.appendChild(k); }
    return w;
  }

  /* ---- the three views ---- */
  function head(title, sub){
    var r = mk("div", "jn-row"), p = btn("‹", "nav", function(){ if (s.d && s.d.prev) go(s.d.prev); }), n = btn("›", "nav", function(){ if (s.d && s.d.next) go(s.d.next); }), t = mk("div");
    p.disabled = !(s.d && s.d.prev); n.disabled = !(s.d && s.d.next); p.setAttribute("aria-label", J("earlier")); n.setAttribute("aria-label", J("later"));
    t.style.flex = "1 1 150px"; t.appendChild(mk("h3", null, title)); if (sub) t.appendChild(mk("p", "mut", sub));
    r.appendChild(p); r.appendChild(t); r.appendChild(n); return r;
  }
  function month(){
    var c = mk("section", "jn-card"), d = pd(s.day), y = d.getFullYear(), m = d.getMonth(), last = new Date(y, m + 1, 0).getDate(), g = mk("div", "jn-cal"), i, ttl = d.toLocaleDateString(LOC(), {month:"long", year:"numeric"});
    c.appendChild(head(ttl.charAt(0).toUpperCase() + ttl.slice(1)));
    for (i = 0; i < 7; i++) g.appendChild(mk("div", "jn-dow", new Date(2026, 1, 1 + i).toLocaleDateString(LOC(), {weekday:"short"})));
    for (i = 0; i < new Date(y, m, 1).getDay(); i++) g.appendChild(mk("span"));
    for (i = 1; i <= last; i++) (function(n){
      var key = iso(new Date(y, m, n)), x = rec(key), e = mk(x ? "button" : "div", "jn-d" + (x ? "" : " none"));
      if (x){ e.type = "button"; var ph = o.staff ? (x.photos || [])[0] : idsOf(x)[0]; if (o.staff && idsOf(x)[0]) ph = idsOf(x)[0];
        e.setAttribute("aria-label", dayName(key) + ", " + photosN(o.staff ? x.count || 0 : idsOf(x).length) + (o.staff ? ", " + J("st." + x.state) : ""));
        e.appendChild(ph ? pic(ph) : mk("span", "w", J("work"))); e.addEventListener("click", function(){ go(key, "day"); }); }
      e.appendChild(mk("b", null, n)); if (x && o.staff && s.d.share) e.appendChild(mk("i", x.state)); g.appendChild(e);
    })(i);
    c.appendChild(g);
    if (s.d && !s.d.days.length) c.appendChild(mk("p", "mut", J("noneMonth")));
    if (o.staff && s.d && s.d.share && s.d.days.length) c.appendChild(mk("p", "mut", J("legend")));
    return c;
  }
  function week(){
    var c = mk("section", "jn-card"), r = range(), l = s.d ? s.d.days : [], w = l.filter(function(x){ return x.state === "waiting" && s.d.today && x.day < s.d.today; });
    c.appendChild(head(J("weekOf", {a:fdate(r[0]), b:fdate(r[1])})));
    if (o.staff && s.d && s.d.share && w.length){ var a = btn(s.busy ? J("sharing") : w.length === 1 ? J("approveWeek1") : J("approveWeek", {n:w.length}), "go", function(){ share(w); }), ar = mk("div", "jn-row jn-acts"); a.disabled = !!s.busy; ar.appendChild(a); ar.appendChild(mk("p", "mut", J("weekHint"))); c.appendChild(ar); }
    var box = mk("div");
    l.forEach(function(x){
      var ids = idsOf(x), b = mk("button", "jn-w"), t = mk("span", "t"), m = mk("span"), h = o.staff && x.state !== "shared" ? x.count || 0 : ids.length; b.type = "button";
      if (ids[0]) t.appendChild(pic(ids[0])); else t.textContent = J("noPhotos");
      m.appendChild(mk("b", null, dayName(x.day))); m.appendChild(mk("br")); m.appendChild(document.createTextNode(bodyOf(x))); var sub = [h ? photosN(h) : "", weather(x.weather)].filter(Boolean).join(" · "); if (sub){ m.appendChild(mk("br")); m.appendChild(mk("span", "mut", sub)); }
      b.appendChild(t); b.appendChild(m); if (o.staff && s.d.share) b.appendChild(chip(x)); b.addEventListener("click", function(){ go(x.day, "day"); }); box.appendChild(b);
      if (w.indexOf(x) >= 0 && s.d.share && ids.length){ var st = mk("div", "jn-strip"); ids.forEach(function(id){ st.appendChild(tile(x, id, ids, false)); }); box.appendChild(st); }
    });
    if (s.d && !l.length) box.appendChild(mk("p", "mut", J("noneWeek")));
    c.appendChild(box); return c;
  }
  function day(){
    var x = rec(s.day), c = mk("section", "jn-card"), mgr = !!(o.staff && s.d && s.d.share);
    c.appendChild(head(dayName(s.day), x ? weather(x.weather) : ""));
    if (!s.d) return c;
    if (!x){ c.appendChild(mk("p", "mut", J("noneDay"))); return c; }
    var pick = mgr && (x.state !== "shared" || s.editing === x.day), all = x.photos || [], ids = idsOf(x), show = o.staff && (pick || x.state !== "shared") ? all : ids;
    if (mgr && x.shared && x.shared.more && !pick){ var mo = mk("div", "jn-row"); mo.appendChild(mk("span", "jn-chip", x.shared.more === 1 ? J("more1") : J("more", {n:x.shared.more}))); mo.appendChild(btn(J("look"), "", function(){ s.editing = x.day; render(); })); c.appendChild(mo); }
    if (ids[0]){ var h = mk("button", "jn-hero"); h.type = "button"; h.setAttribute("aria-label", J("open")); var hi = mk("img"); hi.alt = ""; hi.decoding = "async"; hi.src = "/_blob/" + ids[0]; h.appendChild(hi); h.addEventListener("click", function(){ view(show, Math.max(0, show.indexOf(ids[0])), pick ? x : null); }); c.appendChild(h); }
    if (pick && s.editing === x.day){
      var ta = mk("textarea"); ta.value = bodyOf(x); ta.maxLength = 1000; ta.setAttribute("aria-label", J("text")); ta.addEventListener("input", function(){ (s.ed[x.day] = s.ed[x.day] || {}).body = ta.value; }); c.appendChild(ta);
    } else c.appendChild(mk("p", "jn-say", bodyOf(x)));
    if (show.length > 1 || (pick && show.length)){ var g = mk("div", "jn-phs"); show.forEach(function(id){ g.appendChild(tile(x, id, show, pick)); }); c.appendChild(g); }
    else if (!show.length) c.appendChild(mk("p", "mut", J("noPhotosDay")));
    if (!mgr) return o.staff ? two(c, x) : c;
    if (pick) c.appendChild(mk("p", "mut", all.length ? J("hint") : J("hintNo")));
    var a = mk("div", "jn-row jn-acts"), dis = function(b){ b.disabled = !!s.busy; a.appendChild(b); return b; };
    if (pick){
      dis(btn(s.busy ? J("sharing") : x.shared ? J("shareAgain") : J("approve"), "go", function(){ if (!bodyOf(x).trim()){ s.err = J("needText"); render(); return; } s.err = ""; share([x]); }));
      if (s.editing !== x.day) dis(btn(J("editText"), "", function(){ s.editing = x.day; render(); var t = root.querySelector("textarea"); if (t) t.focus(); }));
      else dis(btn(J("cancel"), "", function(){ delete s.ed[x.day]; s.editing = ""; render(); }));
      if (x.state === "waiting") dis(btn(J("dont"), "", function(){ var pid = s.pid; hide(pid, x.day, x.id, true, J("heldMsg"), function(id){ hide(pid, x.day, id, false, J("undone")); }); }));
      if (x.state === "held") a.insertBefore(chip(x), a.firstChild);
    } else {
      a.appendChild(chip(x));
      dis(btn(J("change"), "", function(){ s.editing = x.day; render(); }));
      dis(btn(J("takeBack"), "", function(){ var pid = s.pid, old = out(x); hide(pid, x.day, x.id, false, J("hidden"), function(){ old.replaces = null; act({op:"share", project:pid, days:[old]}, function(r){ mark(old.day, "shared", r[0].id, old); toast(J("shared1")); }); }); }));
    }
    c.appendChild(a); return two(c, x);
  }
  function two(c, x){
    var w = mk("div", "jn-two"), t = mk("section", "jn-card jn-team"), d = s.team[x.day]; w.appendChild(c); w.appendChild(t);
    t.appendChild(mk("h3", null, J("teamOnly")));
    if (d === undefined && o.team){ s.team[x.day] = null; o.team(s.pid, x.day, function(v){ s.team[x.day] = v || false; if (s.view === "day" && s.day === x.day && !(root.contains(document.activeElement) && document.activeElement.tagName === "TEXTAREA")) render(); }); }
    if (!d){ t.appendChild(mk("p", "mut", d === false ? J("failed") : L("loading"))); return w; }
    var dl = mk("dl"), add = function(k, v){ if (!v) return; dl.appendChild(mk("dt", null, k)); dl.appendChild(mk("dd", null, v)); };
    add(L("crew"), (d.crew || []).filter(function(p){ return !p.off; }).map(function(p){ return p.name + ((p.work || []).length ? ": " + p.work.map(function(k){ return L("w." + k); }).join(", ") : "") + (p.minutes != null ? ", " + L("hours", {h:(Math.round(p.minutes / 6) / 10).toLocaleString(LOC())}) : ""); }).join("\\n"));
    add(J("crewNote"), (d.crew || []).map(function(p){ return p.notes || ""; }).filter(Boolean).join("\\n"));
    add(J("finished"), (x.punch || []).join("\\n"));
    add(J("calendar"), (d.calendar || []).map(function(e){ return e.title + (e.status ? ": " + (e.status === "done" ? (e.kind === "inspection" ? J("passed") : J("arrived")) : e.status === "failed" ? J("failedI") : J("planned")) : ""); }).join("\\n"));
    add(J("logText"), d.log && d.log.work);
    if (dl.firstChild) t.appendChild(dl); else t.appendChild(mk("p", "mut", J("noTeam")));
    if (d.manager && (d.crew || []).length) t.appendChild(mk("p", "mut", J("hoursNote")));
    var f = btn(J("fullLog"), "", function(){ o.log(x.day); }); f.style.alignSelf = "flex-start"; t.appendChild(f); return w;
  }
  function render(){
    if (!s.pid) return;
    var f = document.activeElement, had = f && root.contains(f) ? (f.getAttribute("aria-label") || "") + "|" + f.textContent : null, y = window.scrollY;
    clear(root);
    var top = mk("div", "jn-row"), seg = mk("div", "jn-seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", J("viewAs"));
    ["day", "week", "month"].forEach(function(v){ var b = mk("button", null, J("v." + v)); b.type = "button"; b.setAttribute("aria-pressed", String(s.view === v)); b.addEventListener("click", function(){ if (s.view === v) return;
      var l = s.d ? s.d.days : [], d = s.day; if (l.length && !rec(d)) d = l[l.length - 1].day; go(d, v); }); seg.appendChild(b); });
    top.appendChild(seg);
    var w = s.d && s.d.waiting || [];
    if (w.length){ var r = mk("div", "jn-row"); r.style.flex = "1 1 240px"; r.appendChild(mk("span", "jn-chip", w.length === 1 ? J("waiting1") : J("waitingN", {n:w.length})));
      if (!(s.view === "day" && w.length === 1 && w[0] === s.day)) r.appendChild(btn(J(s.view === "day" && w.indexOf(s.day) >= 0 ? "nextWaiting" : "review"), "", function(){ var i = w.indexOf(s.day); go(s.view === "day" && i >= 0 ? w[(i + 1) % w.length] : w[0], "day"); })); top.appendChild(r); }
    root.appendChild(top);
    if (s.err) { var e = mk("div", "jn-err", s.err); e.setAttribute("role", "alert"); root.appendChild(e); }
    if (!s.d && !s.err) { var c0 = mk("section", "jn-card"); c0.style.minHeight = "50vh"; c0.appendChild(mk("p", "mut", L("loading"))); root.appendChild(c0); }
    else if (s.d) root.appendChild(s.view === "month" ? month() : s.view === "week" ? week() : day());
    if (had) { var bs = root.querySelectorAll("button"), i; for (i = 0; i < bs.length; i++) if ((bs[i].getAttribute("aria-label") || "") + "|" + bs[i].textContent === had){ bs[i].focus({preventScroll:true}); break; } }
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo({top:y, behavior:"instant"});
  }
  return {
    pid: function(){ return s.pid; },
    mount: function(host, pid){
      if (s.pid !== pid){ s.pid = pid; s.d = null; s.key = ""; s.err = ""; s.ed = {}; s.team = {}; s.editing = ""; s.busy = ""; s.first = true; s.view = "month"; s.day = todayIso();
        try { var k = JSON.parse(sessionStorage.getItem("ub-jn:" + pid) || "null"); if (k && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(k.d) && /^(day|week|month)$/.test(k.v)){ s.view = k.v; s.day = k.d; s.first = false; } } catch(e){}
        host.appendChild(root); load(); return; }
      host.appendChild(root); render(); this.tick();
    },
    /* the Hub calls this on every redraw: look again after a minute, or at once when something changed */
    tick: function(now){ if (s.pid && root.isConnected && !s.busy && (now || Date.now() - s.at > 60000)) { s.at = Date.now(); load(true); } }
  };
}
`;
