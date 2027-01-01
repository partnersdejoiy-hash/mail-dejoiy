/* ============ Dejoiy Mail — joi-summary.js : "Summarise" on every open mail, like Copilot in Outlook ============
   One tap and Joi writes a short summary of the conversation: the main points, any dates, and what
   you need to do. The mail text goes to Joi's own server only when you ask, never on its own. */
(function(){
"use strict";

// Joi's answers come from her API server (the Joi web app itself is only the page)
const JOI_API_DEFAULT = "https://joi-api.130-210-33-30.sslip.io";
const cache = new Map();   // thread id -> finished summary, for this visit
let cfgPromise = null;
const cfg = () => cfgPromise || (cfgPromise = (window.Live?.enabled ? Live.request("joi") : Promise.resolve({})).catch(()=>({})));
async function apiBase(){
  const c = await cfg(), url = (c.url||"").replace(/\/+$/,""), api = (c.api||"").replace(/\/+$/,"");
  const base = api && api !== url ? api : JOI_API_DEFAULT;   // JOI_API_URL set on the server wins
  return (base.endsWith("/api") ? base : base + "/api");
}

const plain = html => { const d=document.createElement("div"); d.innerHTML=String(html||"");
  d.querySelectorAll("blockquote, .gmail_quote, style, script").forEach(n=>n.remove());   // earlier replies are in the thread already
  d.querySelectorAll("br,p,div,li,tr,h1,h2,h3,h4").forEach(n=>n.append("\n"));   // keep lines apart ("Hi!" and the next line)
  return (d.textContent||"").replace(/[ \t\u00a0]+/g," ").replace(/ *\n[\s]*/g,"\n").trim(); };
function threadText(messages){
  const out = messages.map(m=>`From: ${m.from?.name||""} <${m.from?.email||""}>\nDate: ${new Date(m.date).toLocaleString()}\nSubject: ${m.subject||"(no subject)"}\n${plain(m.body).slice(0,6000)}`);
  return out.join("\n\n---\n\n").slice(-12000);
}
const PROMPT = "Summarise this email conversation for me, the reader, like Copilot's summary in Outlook. " +
  "Give 2 to 5 short bullet points, each starting with \"• \": the main point, any dates, deadlines, amounts or codes, " +
  "and what I need to do (say \"No action needed\" if nothing). Leave out anything the email doesn't contain: " +
  "never write a bullet saying there are no dates or amounts. Write in the same language as the email. " +
  "Plain text only, no greeting, no heading, no closing line, and don't repeat the subject.";

/* Joi streams her answer as server-sent events: data: {"text":"…"} … data: {"done":true} */
async function ask(text, onText, signal){
  const c = await cfg();
  const res = await fetch(await apiBase() + "/chat/message", {method:"POST", signal,
    headers:{"Content-Type":"application/json"},
    body: JSON.stringify({appId:"mail", ...(c.token?{appToken:c.token}:{}), messages:[{role:"user", content: PROMPT + "\n\nTHE EMAIL:\n" + text}]})});
  if(!res.ok || !res.body) throw new Error("Joi can't be reached right now. Try again in a bit.");
  const reader = res.body.getReader(), dec = new TextDecoder(); let all = "", buf = "";
  for(;;){
    const {done, value} = await reader.read(); if(done) break;
    buf += dec.decode(value, {stream:true});
    const lines = buf.split("\n"); buf = lines.pop();
    for(const line of lines){
      if(!line.startsWith("data:")) continue;
      let msg; try{ msg = JSON.parse(line.slice(5).trim()); }catch(_){ continue; }
      if(msg.error) throw new Error(msg.error);
      if(msg.text){ all += msg.text; onText(clean(all)); }
    }
  }
  if(!clean(all).trim()) throw new Error("Joi didn't send a summary this time. Try again.");
  return clean(all);
}
// Joi tags her mood for her animations ([EMOTION:happy]); the summary doesn't need it
const clean = t => String(t).replace(/\[EMOTION:[^\]]*\]?/gi,"").replace(/\[EMOTION[^\]]*$/i,"").replace(/\*\*(.+?)\*\*/g,"$1").trim();
// one line reads as a sentence; several become a bullet list, whatever marks Joi used
const toHtml = t => { const lines=t.split(/\n+/).map(l=>l.trim().replace(/^([•\-*]|\d+[.)])\s*/,"")).filter(Boolean);
  return lines.length>1 ? `<ul>${lines.map(l=>`<li>${esc(l)}</li>`).join("")}</ul>` : `<p>${esc(lines[0]||"")}</p>`; };

window.JoiSummary = {
  /* The bar that goes at the top of an open conversation. */
  html(){
    return `<div class="joi-sum" data-joisum>
      <button type="button" class="joi-sum-btn" data-joisum-go><img src="/assets/brand/joi-profile.webp?v=10" alt="" width="22" height="22"><span>Summarise with Joi</span></button>
      <div class="joi-sum-box" hidden aria-live="polite"></div></div>`;
  },
  bind(root, threadId, messages){
    const bar = root.querySelector("[data-joisum]"); if(!bar) return;
    const btn = bar.querySelector("[data-joisum-go]"), box = bar.querySelector(".joi-sum-box");
    const show = (body, state) => {
      box.hidden = false; btn.hidden = true;
      box.innerHTML = `<div class="js-head"><img src="/assets/brand/joi-profile.webp?v=10" alt="" width="20" height="20"><b>Summary by Joi</b>${state==="busy"?`<span class="js-dots" aria-label="Joi is writing"><i></i><i></i><i></i></span>`:""}</div>
        <div class="js-text">${body}</div>
        ${state==="done"?`<div class="js-foot"><small>Joi is an AI. It can make mistakes.</small><span><button type="button" class="btn sm" data-js-copy>Copy</button><button type="button" class="btn sm" data-js-ask>Ask Joi</button><button type="button" class="btn sm" data-js-again aria-label="Summarise again">↻</button></span></div>`:""}
        ${state==="error"?`<div class="js-foot"><span><button type="button" class="btn sm" data-js-again>Try again</button></span></div>`:""}`;
      box.querySelector("[data-js-copy]")?.addEventListener("click", ()=> navigator.clipboard.writeText(cache.get(threadId)||"").then(()=>App.toast("Summary copied."),()=>App.toast("Couldn't copy.")));
      box.querySelector("[data-js-ask]")?.addEventListener("click", ()=> window.JoiDock?.open({id:threadId, ids:messages.map(m=>m.id), subject:messages[0]?.subject||"", text:threadText(messages), summary:cache.get(threadId)||""}));
      box.querySelector("[data-js-again]")?.addEventListener("click", ()=>{ cache.delete(threadId); run(); });
    };
    const run = async ()=>{
      show(`<p class="js-wait">Reading the conversation…</p>`, "busy");
      try{
        const text = await ask(threadText(messages), t=>{ if(document.body.contains(box)) show(toHtml(t), "busy"); });
        cache.set(threadId, text);
        if(document.body.contains(box)) show(toHtml(text), "done");
      }catch(e){ if(document.body.contains(box)) show(`<p class="js-err">${esc(e.name==="TypeError"?"Joi can't be reached right now. Check your connection and try again.":e.message)}</p>`, "error"); }
    };
    if(cache.has(threadId)) show(toHtml(cache.get(threadId)), "done");
    btn.addEventListener("click", run);
  },
};
})();
