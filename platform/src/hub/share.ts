// "Share" button on a Hub project (owner/admin/office; share builder 0018, plan docs/adr/plan-hub-main.md §2).
// Opens the website's share builder for the project shown (its website side is set up on first use).
export const SHARE_BUTTON_STYLE = `<style>
.ub-share{display:inline-flex;align-items:center;gap:6px;margin-top:8px;height:32px;padding:0 14px;border-radius:999px;background:rgba(14,14,16,.92);
border:1px solid rgba(255,255,255,.16);color:#fff;font:600 13px "IBM Plex Sans",system-ui,sans-serif;text-decoration:none;width:max-content}
.ub-share:hover,.ub-share:focus-visible{background:rgba(40,39,42,.95);outline:none;box-shadow:0 0 0 3px rgba(255,255,255,.25)}
.ub-share[hidden]{display:none}.ub-share svg{width:15px;height:15px}
@media print{.ub-share{display:none}}
</style>`;
export const SHARE_BUTTON_SCRIPT = `(function(){
var cell=document.querySelector(".titleblock .tb-project");if(!cell)return;
var a=document.createElement("a");a.className="ub-share";a.href="#";a.hidden=true;
a.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/></svg><span></span>';
a.lastChild.textContent=window.UBL?window.UBL("hub.m.shareBtn"):"Share with client & subs";
cell.appendChild(a);
function pid(){var H=window.__hubAPI;return H&&H.pid&&H.pid!==H.COMPANY?H.pid:"";}
function sync(){a.hidden=!pid();}
a.addEventListener("click",function(e){e.preventDefault();var p=pid();if(p)location.href="/projects/hub/"+encodeURIComponent(p)+"?to=share";});
var n=document.getElementById("tb-name");if(n)new MutationObserver(sync).observe(n,{childList:true,characterData:true,subtree:true});
setTimeout(sync,500);setTimeout(sync,2000);
})();`;
