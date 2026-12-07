// One project list (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §1): Add a Project lives only in the Hub.
// The website's "+ New project" buttons go to /hub#add-project; this opens the Hub's own Add a Project form once the
// project menu is ready (the same thing as picking "+ Add a Project…" in it). The Hub's own start-up replaces an
// unknown #… with #overview, so ADD_PROJECT_FLAG notes the request before the Hub's script runs.
export const ADD_PROJECT_FLAG = `window.__ubAddProject=location.hash==="#add-project";`;
export const ADD_PROJECT_SCRIPT = `(function(){
if(!window.__ubAddProject)return;
var n=0;(function tryOpen(){var s=document.getElementById("proj-sel");
if(s&&s.querySelector('option[value="__add"]')){setTimeout(function(){s.value="__add";s.dispatchEvent(new Event("change",{bubbles:true}));},200);return;}
if(++n<150)setTimeout(tryOpen,100);})();
})();`;
