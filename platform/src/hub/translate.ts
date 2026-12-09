// Translation of typed text on the Project Hub page (plan docs/plans/translation.md; migration 0033; same rules as
// src/components/Translated.tsx on the website pages). Staff pages only.
//  - Punch list: titles in the rows and cards (and the open-items list on the overview); title and description in the open item (under the fields).
//  - RFIs: the subject in the list; subject, question and answer in the open RFI (under the fields).
//  - From clients & subs: the note on each photo.
// The same local word check as the website (src/lib/translate-detect.ts, through toString) decides what is sent: only
// text that looks like the other language. Only record paths and field names go to /api/translate; the server re-reads
// the text through the person's own access and never translates their own text. Any failure leaves the original.
// Built with createElement / textContent only (never HTML). Lists show the translation and a short grey line; the open
// item shows "Show original" (the field itself) and "Fix translation".
import { guessLang } from "@/lib/translate-detect";

const DETECT = guessLang.toString();

export const TRANSLATE_SCRIPT = `(function(){
var L=window.UBL,LANG=window.UB_LANG==="es"?"es":"en";if(!L||!window.fetch||!window.MutationObserver)return;
var guessLang=${DETECT};
function needs(t){var g=guessLang(t);return g!==null&&g!==LANG;}
var cache={},queue=[],timer=null,off=false,office=false;
function post(body){return fetch("/api/translate",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(body)});}
function ask(path,field,text,cb){
  if(off||!text||!needs(text))return cb(null);
  var k=path+"|"+field+"|"+LANG+"|"+text,c=cache[k];
  if(c){if(c.done)cb(c.v);else c.cbs.push(cb);return;}
  cache[k]={done:false,v:null,cbs:[cb]};queue.push({path:path,field:field,k:k});
  if(!timer)timer=setTimeout(flush,60);
}
function flush(){
  timer=null;var b=queue.splice(0,40);if(queue.length)timer=setTimeout(flush,0);if(!b.length)return;
  post({items:b.map(function(x){return{path:x.path,field:x.field};})}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;}).then(function(j){
    if(j&&typeof j.office==="boolean")office=j.office;
    var res=j&&Array.isArray(j.results)?j.results:[];
    if(res.some(function(x){return x&&x.skip==="off";}))off=true;
    b.forEach(function(it){
      var x=res.find(function(y){return y&&y.path===it.path&&y.field===it.field;});
      var ok=x&&typeof x.text==="string"&&(x.from==="en"||x.from==="es");
      // a failure is remembered for this visit only (the page redraws often; no retry loop)
      var c=cache[it.k],v=ok?{from:x.from,text:x.text,unsure:Array.isArray(x.unsure)?x.unsure:[]}:null;
      c.done=true;c.v=v;var f=c.cbs;c.cbs=[];f.forEach(function(g){try{g(v);}catch(e){}});
    });
  });
}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function fromLine(v){return L(v.from==="es"?"hub.tr.fromEs":"hub.tr.fromEn");}
function unsureBox(v){
  if(!v.unsure.length)return null;var u=el("span","ubtx-unsure");u.setAttribute("role","note");
  v.unsure.forEach(function(x){if(!x||typeof x.phrase!=="string")return;var o=(Array.isArray(x.options)?x.options:[]).filter(function(s){return typeof s==="string";}).map(function(s){return "\\u201c"+s+"\\u201d";}).join(L("hub.tr.or"));
    u.appendChild(el("span",null,"\\u26a0 "+L("hub.tr.unsure",{phrase:x.phrase,options:o})));});
  return u;
}
function pid(){var h=window.__hubAPI;return h&&h.pid?String(h.pid):"";}

// lists: the translation in place of the text, a short grey line under it (the open item has the buttons)
function inList(node,path,field){
  if(node.hasAttribute("data-ubtx"))return;var orig=node.textContent||"";node.setAttribute("data-ubtx","1");
  ask(path,field,orig.trim(),function(v){
    if(!v||!node.isConnected||node.textContent!==orig)return;
    node.textContent=v.text;node.setAttribute("lang",LANG);node.setAttribute("data-ubtx","translated");node.title=orig;
    node.appendChild(el("span","ubtx-line ubtx-mini",fromLine(v)));
  });
}
// a text with the full line: Show original · Fix translation
function inText(node,path,field){
  if(node.hasAttribute("data-ubtx"))return;var orig=node.textContent||"";node.setAttribute("data-ubtx","1");
  ask(path,field,orig.trim(),function(v){
    if(!v||!node.isConnected||node.textContent!==orig)return;
    var shown=true,txt=el("span",null,v.text),line=el("span","ubtx-line"),tog=el("button","ubtx-link",L("hub.tr.showOrig")),fix=el("button","ubtx-link",L("hub.tr.fix")),un=unsureBox(v);
    tog.type=fix.type="button";
    tog.addEventListener("click",function(e){e.stopPropagation();shown=!shown;txt.textContent=shown?v.text:orig;tog.textContent=L(shown?"hub.tr.showOrig":"hub.tr.showTr");node.setAttribute("data-ubtx",shown?"translated":"original");if(un)un.hidden=!shown;});
    fix.addEventListener("click",function(e){e.stopPropagation();fixDialog(path,field,orig,v,function(t){v.text=t;v.unsure=[];if(un){un.remove();un=null;}shown=true;txt.textContent=t;tog.textContent=L("hub.tr.showOrig");node.setAttribute("data-ubtx","translated");});});
    line.appendChild(el("span",null,fromLine(v)));line.appendChild(el("span",null," \\u00b7 "));line.appendChild(tog);line.appendChild(el("span",null," \\u00b7 "));line.appendChild(fix);
    node.textContent="";node.appendChild(txt);node.appendChild(line);if(un)node.appendChild(un);node.setAttribute("data-ubtx","translated");txt.setAttribute("lang",LANG);
  });
}
// an edit field (the original stays in the field): the translation in a box under it
function underField(f,path,field){
  if(!f||f.hasAttribute("data-ubtx"))return;f.setAttribute("data-ubtx","1");var orig=f.value||"";
  ask(path,field,orig.trim(),function(v){
    if(!v||!f.isConnected||f.value!==orig)return;
    var box=el("div","ubtx-box"),txt=el("p",null,v.text),line=el("span","ubtx-line"),fix=el("button","ubtx-link",L("hub.tr.fix")),un=unsureBox(v);
    fix.type="button";txt.setAttribute("lang",LANG);box.setAttribute("data-ubtx-for",field);
    fix.addEventListener("click",function(e){e.stopPropagation();fixDialog(path,field,orig,v,function(t){v.text=t;v.unsure=[];txt.textContent=t;if(un){un.remove();un=null;}});});
    box.appendChild(el("small","ubtx-lbl",L("hub.tr.label")));box.appendChild(txt);
    line.appendChild(el("span",null,fromLine(v)));line.appendChild(el("span",null," \\u00b7 "));line.appendChild(fix);box.appendChild(line);if(un)box.appendChild(un);
    f.insertAdjacentElement("afterend",box);
  });
}

function fixDialog(path,field,orig,v,done){
  var prev=document.activeElement,wrap=el("div","ubtx-fix-wrap"),form=el("form","ubtx-fix"),h=el("h2",null,L("hub.tr.fix"));
  form.setAttribute("role","dialog");form.setAttribute("aria-modal","true");h.id="ubtx-fix-h";form.setAttribute("aria-labelledby","ubtx-fix-h");
  var o=el("div","ubtx-fix-orig");o.appendChild(el("small",null,L("hub.tr.original")));o.appendChild(el("p",null,orig));
  var lab=el("label",null,L("hub.tr.meaning")),ta=el("textarea","input");ta.rows=3;ta.maxLength=4000;ta.value=v.text;lab.appendChild(ta);
  form.appendChild(h);form.appendChild(o);form.appendChild(lab);form.appendChild(el("p","ubtx-faint",L("hub.tr.fixHelp")));
  var ck=null,term=null,mean=null;
  if(office){
    var cl=el("label","ubtx-ck");ck=el("input");ck.type="checkbox";cl.appendChild(ck);cl.appendChild(el("span",null,L("hub.tr.termAdd")));form.appendChild(cl);
    var tw=el("div","ubtx-fix-term");tw.hidden=true;
    var l1=el("label",null,L("hub.tr.term"));term=el("input","input");term.maxLength=80;term.placeholder=L("hub.tr.termPh");l1.appendChild(term);
    var l2=el("label",null,L("hub.tr.termMeaning"));mean=el("input","input");mean.maxLength=200;mean.placeholder=L("hub.tr.termMeaningPh");l2.appendChild(mean);
    tw.appendChild(l1);tw.appendChild(l2);tw.appendChild(el("p","ubtx-faint",L("hub.tr.termHelp")));form.appendChild(tw);
    ck.addEventListener("change",function(){tw.hidden=!ck.checked;});
  }
  var err=el("p","ubtx-fix-err");err.setAttribute("role","alert");err.hidden=true;form.appendChild(err);
  var btns=el("div","ubtx-fix-btns"),cancel=el("button","btn",L("hub.tr.cancel")),save=el("button","btn btn-primary",L("hub.tr.save"));cancel.type="button";save.type="submit";
  btns.appendChild(cancel);btns.appendChild(save);form.appendChild(btns);wrap.appendChild(form);document.body.appendChild(wrap);ta.focus();
  function close(){wrap.remove();document.removeEventListener("keydown",key,true);try{if(prev&&prev.focus)prev.focus();}catch(e){}}
  function key(e){if(e.key==="Escape"){e.stopPropagation();close();}}
  document.addEventListener("keydown",key,true);
  cancel.addEventListener("click",close);wrap.addEventListener("mousedown",function(e){if(e.target===wrap)close();});
  function fail(s){err.textContent=s;err.hidden=false;save.disabled=false;}
  form.addEventListener("submit",function(e){
    e.preventDefault();var t=ta.value.trim(),withTerm=ck&&ck.checked,tt=withTerm?term.value.trim():"",mm=withTerm?mean.value.trim():"";
    if(!t||(withTerm&&(!tt||!mm)))return;save.disabled=true;err.hidden=true;
    post({action:"fix",path:path,field:field,text:t}).then(function(r){
      if(!r.ok)return fail(L("hub.tr.failed"));
      done(t);
      if(!withTerm){close();return toast(L("hub.tr.saved"));}
      return post({action:"term",term:tt,meaning:mm}).then(function(r2){
        if(r2.ok){close();return toast(L("hub.tr.termSaved"));}
        fail(L(r2.status===403?"hub.tr.termRefused":"hub.tr.failed"));
      });
    }).catch(function(){fail(L("hub.tr.failed"));});
  });
}
function toast(t){var h=window.__hubAPI;if(h&&h.toast)h.toast(t);}

var ID=/^[A-Za-z0-9_.~:@+-]{1,200}$/;
function sweep(){
  var p=pid();if(off||!ID.test(p))return;var base="hub/projects/"+p+"/";
  document.querySelectorAll("[data-p-open] .prow-t:not([data-ubtx]),[data-p-open] .pcard-t:not([data-ubtx]),[data-p-open] .lrow-t:not([data-ubtx])").forEach(function(n){
    var id=n.closest("[data-p-open]").getAttribute("data-p-open");if(ID.test(id||""))inList(n,base+"punch/"+id,"title");});
  var d=document.querySelector("#pdrawer.open"),pi=window.__ubPOpen;
  if(d&&pi&&ID.test(pi)){underField(d.querySelector("textarea.pd-title:not([data-ubtx])"),base+"punch/"+pi,"title");underField(d.querySelector("textarea.pd-desc:not([data-ubtx])"),base+"punch/"+pi,"description");}
  document.querySelectorAll("tr[data-rfi-open] .vendor:not([data-ubtx])").forEach(function(n){
    var id=n.closest("tr").getAttribute("data-rfi-open");if(ID.test(id||""))inList(n,base+"rfis/"+id,"subject");});
  var ri=window.__ubRfiOpen;
  if(ri&&ID.test(ri)&&document.getElementById("rf-subj")){
    [["rf-subj","subject"],["rf-q","question"],["rf-ans","answer"]].forEach(function(x){var f=document.getElementById(x[0]);if(f&&!f.hasAttribute("data-ubtx"))underField(f,base+"rfis/"+ri,x[1]);});}
  document.querySelectorAll(".gst[data-gst] .gst-note:not([data-ubtx])").forEach(function(n){
    var id=n.closest(".gst").getAttribute("data-gst");if(ID.test(id||""))inText(n,base+"guestphotos/"+id,"note");});
}
var pend=false;
function soon(){if(pend||off)return;pend=true;setTimeout(function(){pend=false;try{sweep();}catch(e){}},80);}
new MutationObserver(soon).observe(document.body,{childList:true,subtree:true});
soon();
})();`;

// Same look as the website's .tx-* (globals.css), in the Hub's own glass style. The dialog grows in from 96% on
// --dur-pop (MOTION.md rule 2); swapping to the original is instant.
export const TRANSLATE_STYLE = `<style>
.ubtx-line{display:block;margin-top:3px;font-size:12px;line-height:1.4;font-weight:400;color:rgba(255,255,255,.62);overflow-wrap:anywhere;white-space:normal}
.ubtx-mini{font-size:11px;margin-top:1px}
.ubtx-link{background:none;border:0;padding:0;font:inherit;color:inherit;text-decoration:underline;text-underline-offset:2px;cursor:pointer;min-height:24px}
@media (hover:hover) and (pointer:fine){.ubtx-link:hover{color:#fff}}
.ubtx-unsure{display:flex;flex-direction:column;gap:2px;margin-top:3px;font-size:12px;line-height:1.4;font-weight:400;color:#ffd27a;overflow-wrap:anywhere}
.ubtx-box{margin:6px 0 2px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.07);font-size:14px;overflow-wrap:anywhere}
.ubtx-box p{margin:2px 0 0;white-space:pre-wrap}
.ubtx-lbl{font-size:11.5px;font-weight:600;color:rgba(255,255,255,.62)}
.ubtx-fix-wrap{position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}
.ubtx-fix{width:min(460px,100%);max-height:calc(100dvh - 32px);overflow:auto;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:16px;background:rgba(16,15,17,.97);border:1px solid rgba(255,255,255,.16);box-shadow:0 24px 50px -18px rgba(0,0,0,.7);color:#fff;animation:ubtx-pop var(--dur-pop,180ms) var(--ease-out,cubic-bezier(.23,1,.32,1))}
.ubtx-fix h2{margin:0;font-size:18px}
.ubtx-fix label{display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:14px}
.ubtx-fix label.ubtx-ck{flex-direction:row;align-items:center;gap:8px;font-weight:500}
.ubtx-fix textarea,.ubtx-fix input.input{width:100%;box-sizing:border-box}
.ubtx-faint{margin:0;font-size:12px;color:rgba(255,255,255,.62)}
.ubtx-fix-orig{padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.07)}
.ubtx-fix-orig p{margin:2px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.ubtx-fix-term{display:grid;gap:8px}
.ubtx-fix-term[hidden]{display:none}
.ubtx-fix-err{margin:0;color:#ff8f8f;font-size:13px}
.ubtx-fix-btns{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
@keyframes ubtx-pop{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.ubtx-fix{animation:none}}
</style>`;
