/* ============ Dejoiy Mail — outlook.js : the Outlook-style look (ribbon, Focused/Other, reading pane) ============
   The look itself is css/outlook.css under html[data-look="outlook"]. This file adds the ribbon under the top bar
   (Home and View tabs, like Outlook's), keeps its buttons in step with what's selected or open, and lets people go
   back to the classic Dejoiy look from View. Every ribbon button presses the app's own button, so nothing works twice. */
(function(){
"use strict";
const root=document.documentElement;
const KEY="dm-look", CARDS="dm-label-cards2";   // new key: colour cards came back on for everyone when they became the default
const look=()=>root.dataset.look||"outlook";
const read=(k,d)=>{ try{ return localStorage.getItem(k)??d; }catch(_){ return d; } };
const write=(k,v)=>{ try{ localStorage.setItem(k,v); }catch(_){ /* private window: lasts until the tab closes */ } };

function setLook(v){
  root.dataset.look=v; write(KEY,v); window.Settings?.apply?.();
  // (the Outlook look opens the reading pane beside the list unless the person picked one: view-mail.js)
  render(); if(window.App) App.render();
}
function setPane(v){
  const sel=document.getElementById("mail-layout");
  write("dm-pane-chosen","1");
  if(sel){ sel.value=v; sel.dispatchEvent(new Event("change",{bubbles:true})); }
  else { root.dataset.mailLayout=v; if(window.Store){ Store.state.prefs.messageLayout=v; Store.save(); } }
  render();
}

// a message is open when the reading pane holds one (its own toolbar may be hidden in this look)
const readerOpen=()=>!!document.querySelector("#reader .thread-message") && document.getElementById("reader-bar")?.style.display!=="none";
const selected=()=>document.querySelectorAll("#msg-list .m-check:checked").length;
/** presses the open message's button, else the list's (for the selected messages) */
function press(readerId,listId){
  const r=document.getElementById(readerId), l=listId&&document.getElementById(listId);
  if(readerOpen() && r) return r.click();
  if(l && selected()) return l.click();
  if(window.App) App.toast(readerId.startsWith("r-reply")||readerId==="r-fwd"||readerId==="r-print"?"Open a message first.":"Select a message first.");
}
const I=n=>(window.Icons?Icons.get(n):"");

const HOME=[
  {id:"new", label:"New mail", icon:"compose", primary:true, run:()=>document.getElementById("compose-btn")?.click()},
  {sep:true},
  {id:"del", label:"Delete", icon:"trash", need:"any", run:()=>press("r-trash","tb-trash")},
  {id:"arch", label:"Archive", icon:"archive", need:"any", run:()=>press("r-archive","tb-archive")},
  {id:"move", label:"Label", icon:"tag", need:"sel", run:()=>press("r-more","tb-label")},
  {id:"spam", label:"Report spam", icon:"spam", need:"any", run:()=>press("r-spam","tb-spam")},
  {sep:true},
  {id:"reply", label:"Reply", icon:"reply", need:"open", run:()=>press("r-reply")},
  {id:"replyall", label:"Reply all", icon:"replyall", need:"open", run:()=>press("r-replyall")},
  {id:"fwd", label:"Forward", icon:"forward", need:"open", run:()=>press("r-fwd")},
  {sep:true},
  {id:"read", label:"Read / Unread", icon:"unread", need:"any", run:()=>press("r-unread","tb-read")},
  {id:"flag", label:"Star", icon:"star", need:"open", run:()=>press("r-star")},
  {id:"print", label:"Print", icon:"print", need:"open", run:()=>press("r-print")},
];
function viewTab(){
  const pane=root.dataset.mailLayout||"list", cards=read(CARDS,"on")==="on";
  return [
    {id:"pane-right", label:"Reading pane right", icon:"layoutright", on:pane==="right", run:()=>setPane("right")},
    {id:"pane-bottom", label:"Reading pane below", icon:"layoutbottom", on:pane==="bottom", run:()=>setPane("bottom")},
    {id:"pane-off", label:"Reading pane off", icon:"layoutlist", on:pane==="list", run:()=>setPane("list")},
    {sep:true},
    {id:"cards", label:"Label colour cards", icon:"tag", on:cards, run:()=>{ write(CARDS,cards?"off":"on"); root.dataset.labelCards=cards?"off":"on"; render(); }},
    {id:"theme", label:"Themes", icon:"palette", run:()=>document.getElementById("theme-btn")?.click()},
    {sep:true},
    {id:"classic", label:"Classic Dejoiy look", icon:"home", run:()=>{ setLook("classic"); window.App&&App.toast("Classic look. Switch back from the palette menu: Outlook look."); }},
  ];
}

let tab="home";
function btn(b){
  if(b.sep) return `<span class="ol-sep" aria-hidden="true"></span>`;
  return `<button type="button" class="ol-cmd${b.primary?" primary":""}${b.on?" on":""}" data-ol="${b.id}" ${b.on!==undefined?`aria-pressed="${!!b.on}"`:""} title="${b.label}">${I(b.icon)}<span>${b.label}</span></button>`;
}
function render(){
  let bar=document.getElementById("ol-ribbon");
  const show=look()==="outlook" && window.App && App.route==="mail";
  if(!show){ if(bar) bar.hidden=true; return; }
  if(!bar){
    bar=document.createElement("div"); bar.id="ol-ribbon"; bar.setAttribute("role","toolbar"); bar.setAttribute("aria-label","Mail commands");
    document.getElementById("topbar").after(bar);
    bar.addEventListener("click",e=>{
      const t=e.target.closest("[data-oltab]"); if(t){ tab=t.dataset.oltab; render(); return; }
      const b=e.target.closest("[data-ol]"); if(!b||b.disabled) return;
      const all=[...HOME,...viewTab()]; all.find(x=>x.id===b.dataset.ol)?.run();
    });
  }
  bar.hidden=false;
  const items=tab==="view"?viewTab():HOME;
  bar.innerHTML=`<div class="ol-tabs" role="tablist">${[["home","Mail"],["view","View"]].map(([k,n])=>`<button type="button" role="tab" data-oltab="${k}" aria-selected="${tab===k}">${n}</button>`).join("")}
    <button type="button" class="ol-help" onclick="document.getElementById('shortcuts-btn')?.click()">Help</button></div>
    <div class="ol-cmds">${items.map(btn).join("")}</div>`;
  sync();
}
/** greys out what can't act right now: nothing selected or open */
function sync(){
  const bar=document.getElementById("ol-ribbon"); if(!bar||bar.hidden) return;
  const open=readerOpen(), sel=selected()>0;
  HOME.forEach(b=>{ if(!b.need) return; const el=bar.querySelector(`[data-ol="${b.id}"]`); if(!el) return;
    el.disabled = b.need==="open" ? !open : b.need==="sel" ? !(sel||open) : !(open||sel); });
}

/* the look starts before the first paint (index.html); here: keep things in step */
root.dataset.labelCards=read(CARDS,"on");   // Dejoiy is all about colour: label cards on unless switched off
window.addEventListener("hashchange",()=>setTimeout(render));
document.addEventListener("change",e=>{ if(e.target.matches?.(".m-check,#sel-all")) setTimeout(sync); });
new MutationObserver(()=>{ clearTimeout(render.t); render.t=setTimeout(()=>{ if(!document.getElementById("ol-ribbon")||document.getElementById("ol-ribbon").hidden) render(); else sync(); },30); })
  .observe(document.getElementById("view"),{childList:true,subtree:true,attributes:true,attributeFilter:["style","class"]});
window.Outlook={setLook,setPane,render,look};
})();
