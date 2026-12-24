// Calendar event invites: the people picker (owner request 2026-12-17, plan docs/plans/event-invites.md, data rows
// approved 2026-12-17). In the Add / edit event form, "Invite people": tap the box, a dropdown lists everyone in the
// company and every business on the Subcontractors page (type to filter); picking one makes a chip, tap again for the
// next person (like starting an iMessage group); ✕ takes a person off. Saved on the event as
// attendees[] = {kind: staff|sub, ref, name}; no email or phone is stored on the event. The database queues the emails
// (migration 0057) and the server function event-notices sends them: "you've been added", changes, cancellations, and
// reminders (5 pm the day before; 7 am on the day, or 1 hour before a timed event).
// The list comes from /api/hub/people (names, and whether an email is on file; never the addresses).
// Everyone who can add events can invite people (owner 2026-12-17). Staff pages only.
// Test: scripts/rehearsal/invites.cjs. Motion (docs/design/MOTION.md): nothing moves.

const STYLE = `<style>
#ev-inv{display:flex;flex-direction:column;gap:6px;position:relative}
#ev-inv .inv-box{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:42px;padding:5px 8px;border:1px solid var(--line,rgba(255,255,255,.18));border-radius:10px;background:var(--field,rgba(255,255,255,.04));cursor:text}
#ev-inv .inv-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:3px 4px 3px 10px;border-radius:999px;background:rgba(120,160,255,.18);font-size:13.5px;line-height:1.3}
#ev-inv .inv-chip.nomail{background:rgba(255,190,80,.16)}
#ev-inv .inv-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
#ev-inv .inv-chip button{border:0;background:transparent;color:inherit;font-size:15px;line-height:1;width:26px;height:26px;border-radius:999px;cursor:pointer}
#ev-inv .inv-chip button:hover{background:rgba(255,255,255,.12)}
#ev-inv input.inv-q{flex:1 1 140px;min-width:120px;border:0;background:transparent;color:inherit;font:inherit;padding:6px 2px;outline:none}
#ev-inv .inv-list{position:absolute;left:0;right:0;top:100%;z-index:50;margin-top:4px;max-height:260px;overflow:auto;padding:4px;border-radius:10px;background:#1d2027;border:1px solid rgba(255,255,255,.16);box-shadow:0 10px 28px rgba(0,0,0,.45)}
#ev-inv .inv-list[hidden]{display:none}
#ev-inv .inv-h{padding:6px 10px 2px;font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:#9aa3b2}
#ev-inv .inv-o{display:flex;justify-content:space-between;gap:10px;width:100%;text-align:left;padding:9px 10px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;cursor:pointer}
#ev-inv .inv-o:hover,#ev-inv .inv-o.on{background:rgba(120,160,255,.18)}
#ev-inv .inv-o small{color:#9aa3b2;white-space:nowrap}
#ev-inv .inv-o .nm{min-width:0;overflow:hidden;text-overflow:ellipsis}
#ev-inv .inv-note{font-size:12.5px;color:#9aa3b2}
</style>`;

const SCRIPT = String.raw`
/* ---------- calendar: invite people (src/hub/invites.ts) ---------- */
(function(){
  var peopleP = null, picked = [], box = null;
  var EN = %WORDS%;
  // the picker's words in the person's language (src/lib/i18n "hub.evinv.*"), English if there is no word for it
  function T(k, v){ var s = window.UBL ? String(window.UBL("hub.evinv." + k, v)) : ""; if (!s || s === "hub.evinv." + k){ s = EN[k] || k; if (v) Object.keys(v).forEach(function(x){ s = s.split("{" + x + "}").join(String(v[x])); }); } return s; }
  function el(t, c, txt){ var e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; }
  function load(){
    if (!peopleP) peopleP = fetch("/api/hub/people", {credentials:"same-origin", cache:"no-store"}).then(function(r){ if (!r.ok) throw new Error("people " + r.status); return r.json(); })
      .then(function(j){ return Array.isArray(j && j.people) ? j.people : []; }).catch(function(e){ peopleP = null; throw e; });
    return peopleP;
  }
  function key(p){ return p.kind + ":" + p.ref; }
  function tidy(list){
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function(a){
      if (!a || (a.kind !== "staff" && a.kind !== "sub") || !/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(String(a.ref || ""))) return;
      var k = a.kind + ":" + a.ref; if (seen[k] || out.length >= 30) return; seen[k] = 1;
      out.push({kind:a.kind, ref:String(a.ref), name:String(a.name || "").slice(0, 200)});
    });
    return out;
  }
  window.__ubInvMount = function(d){
    box = document.getElementById("ev-inv"); if (!box) return;
    picked = tidy(d && d.attendees);
    while (box.firstChild) box.removeChild(box.firstChild);
    var lab = el("span", null, T("label")); box.appendChild(lab);
    var chips = el("div", "inv-box"), q = el("input", "inv-q"), list = el("div", "inv-list"), note = el("span", "inv-note", T("note"));
    q.type = "text"; q.placeholder = T("ph"); q.setAttribute("autocomplete", "off"); q.setAttribute("aria-label", T("aria"));
    q.setAttribute("data-inv-q", ""); list.hidden = true; list.setAttribute("role", "listbox");
    chips.appendChild(q); box.appendChild(chips); box.appendChild(list); box.appendChild(note);
    var all = [], hasMail = {}, onIdx = 0, shown = [];
    function paintChips(){
      Array.prototype.slice.call(chips.querySelectorAll(".inv-chip")).forEach(function(c){ chips.removeChild(c); });
      picked.forEach(function(p, i){
        var c = el("span", "inv-chip" + (hasMail[key(p)] === false ? " nomail" : "")); c.setAttribute("data-inv-chip", key(p));
        c.appendChild(el("span", null, p.name || T("person")));
        if (hasMail[key(p)] === false) c.title = T("noEmailTip");
        var x = el("button", null, "\u00d7"); x.type = "button"; x.setAttribute("aria-label", T("remove", {name:p.name || T("person")}));
        x.addEventListener("click", function(e){ e.stopPropagation(); picked.splice(i, 1); paintChips(); paintList(); q.focus(); });
        c.appendChild(x); chips.insertBefore(c, q);
      });
    }
    function paintList(){
      while (list.firstChild) list.removeChild(list.firstChild);
      var t = q.value.trim().toLowerCase(), have = {};
      picked.forEach(function(p){ have[key(p)] = 1; });
      shown = all.filter(function(p){ return !have[key(p)] && (!t || (p.name + " " + p.note).toLowerCase().indexOf(t) >= 0); }).slice(0, 80);
      if (onIdx >= shown.length) onIdx = 0;
      var last = "";
      shown.forEach(function(p, i){
        var g = p.kind === "staff" ? T("team") : T("subs");
        if (g !== last){ list.appendChild(el("div", "inv-h", g)); last = g; }
        var o = el("button", "inv-o" + (i === onIdx ? " on" : "")); o.type = "button"; o.setAttribute("role", "option"); o.setAttribute("data-inv-opt", key(p));
        o.appendChild(el("span", "nm", p.name));
        o.appendChild(el("small", null, p.email ? (p.kind === "staff" ? "" : p.note) : T("noEmail")));
        o.addEventListener("mousedown", function(e){ e.preventDefault(); });
        o.addEventListener("click", function(){ pick(p); });
        list.appendChild(o);
      });
      if (!shown.length) list.appendChild(el("div", "inv-h", all.length ? T("noMatch") : T("loading")));
    }
    function pick(p){ picked.push({kind:p.kind, ref:p.ref, name:p.name}); q.value = ""; onIdx = 0; paintChips(); paintList(); list.hidden = false; q.focus(); }
    function open(){ list.hidden = false; paintList(); }
    chips.addEventListener("click", function(){ q.focus(); open(); });
    q.addEventListener("focus", open);
    q.addEventListener("input", function(){ onIdx = 0; open(); });
    q.addEventListener("blur", function(){ setTimeout(function(){ if (document.activeElement !== q) list.hidden = true; }, 150); });
    q.addEventListener("keydown", function(e){
      if (e.key === "ArrowDown" || e.key === "ArrowUp"){ e.preventDefault(); if (shown.length){ onIdx = (onIdx + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length; paintList(); } }
      else if (e.key === "Enter"){ e.preventDefault(); if (shown[onIdx]) pick(shown[onIdx]); }
      else if (e.key === "Escape"){ if (!list.hidden){ e.stopPropagation(); list.hidden = true; } }
      else if (e.key === "Backspace" && !q.value && picked.length){ picked.pop(); paintChips(); paintList(); }
    });
    paintChips();
    load().then(function(ps){
      all = ps; ps.forEach(function(p){ hasMail[key(p)] = !!p.email; });
      // a saved person keeps their saved name; the list's newer name is used when it changed
      picked.forEach(function(a){ var m = ps.filter(function(p){ return key(p) === key(a); })[0]; if (m) a.name = m.name; });
      paintChips(); if (!list.hidden) paintList();
    }, function(){ note.textContent = T("loadFail"); });
  };
  // the event as saved: the people picked (or, if the picker never opened, the ones it already had)
  window.__ubInvOut = function(out, d){
    var mounted = box && document.getElementById("ev-inv") === box && box.isConnected;
    var list = mounted ? picked : tidy(d && d.attendees);
    if (list.length) out.attendees = tidy(list); else delete out.attendees;
  };
})();
`;

const INV_EN: Record<string, string> = {"label": "Invite people (they get an email)", "ph": "Add a person or sub…", "aria": "Invite people", "team": "Our team", "subs": "Subcontractors", "noEmail": "no email on file", "noMatch": "No one else matches", "loading": "Loading…", "note": "An email now, then reminders: 5 pm the day before, and 7 am on the day (or 1 hour before, if it has a time).", "noEmailTip": "No email on file: they won't get emails", "remove": "Remove {name}", "person": "Person", "loadFail": "Couldn't load the people list. The people already on this event stay on it."};
const WHO = '<label class="field span2"><span>Who (inspector, sub, attendees)</span>';
const MOUNT = '$("#ev-save").onclick = async () => {';
const OUT = "if (d.autoAt) out.autoAt = d.autoAt;";
const SCRIPT_MARK = "/* ---------- change orders ---------- */";
const CAL_SEC = '<section id="v-calendar"';

type Fix = { name: string; find: string; replace: string };
export const INVITE_FIXES: Fix[] = [
  { name: "inv-style", find: CAL_SEC, replace: STYLE + CAL_SEC },
  { name: "inv-field", find: WHO, replace: '<div class="field span2" id="ev-inv"></div>\n      ' + WHO },
  { name: "inv-mount", find: MOUNT, replace: "try { if (window.__ubInvMount) window.__ubInvMount(d); } catch(e){}\n  " + MOUNT },
  { name: "inv-out", find: OUT, replace: "if (window.__ubInvOut) window.__ubInvOut(out, d); " + OUT },
  { name: "inv-script", find: SCRIPT_MARK, replace: SCRIPT.replace("%WORDS%", () => JSON.stringify(INV_EN).replace(/</g, "\\u003c")) + "\n" + SCRIPT_MARK },
];
// All fixes or none: if any text moved, the Hub loads exactly as before (no picker; attendees already on events stay
// in the database but an edit on such a page would drop them, so scripts/rehearsal/invites.cjs checks the picker is on the staff page).
export function withInvites(html: string): string {
  let out = html;
  for (const f of INVITE_FIXES) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
