/* Reactions on mail, like Outlook: Dejoiy's own animated emojis, each one the Letter D envelope with a face.
   They are kept on the server by the mail's Message-ID, so the sender and everyone the mail went to on
   Dejoiy Mail see the same reactions. One reaction per person per mail; picking it again takes it back. */
const Reactions = (()=>{
  const KINDS = [["like","Like"],["love","Love"],["haha","Haha"],["wow","Wow"],["yay","Yay"],["sad","Sad"]];
  const NAME = Object.fromEntries(KINDS);
  const INK = "#121212";
  const body = c => `<path class="rx-b" d="M14 20H56A30 30 0 0 1 56 80H14Q8 80 8 74V26Q8 20 14 20Z" fill="${c}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
  const flap = `<path class="rx-flap" d="M11 23L40 46L71 22" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`;
  const dots = `<circle cx="30" cy="58" r="3.6" fill="${INK}"/><circle cx="50" cy="58" r="3.6" fill="${INK}"/>`;
  const heart = (x, y, s, fill, cls="") => `<path class="${cls}" transform="translate(${x} ${y}) scale(${s})" d="M0 3C-2-2-9-1-9 4C-9 9 0 13 0 15C0 13 9 9 9 4C9-1 2-2 0 3Z" fill="${fill}" stroke="${INK}" stroke-width="${2/s}" stroke-linejoin="round"/>`;
  const ART = {
    like: body("#FFD23F") + flap + dots + `<path d="M31 66Q40 73 49 66" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`
      + `<g class="rx-thumb"><path d="M70 62V88H62V62Z" fill="#fff" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/><path d="M70 63L76 48C78 43 85 45 84 50L82 60H90C94 60 96 64 95 67L91 83C90 86 88 88 85 88H70Z" fill="#fff" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/></g>`,
    love: body("#FF4FA3") + flap + heart(30,53,.62,"#fff") + heart(50,53,.62,"#fff") + `<path d="M31 67Q40 74 49 67" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`
      + heart(80,26,.8,"#FF4FA3","rx-fly rx-f1") + heart(90,48,.55,"#fff","rx-fly rx-f2"),
    haha: `<g class="rx-shake">${body("#FF8A3D")}${flap}<path d="M25 59L30 54L35 59M45 59L50 54L55 59" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M29 64H52Q51 77 40.5 77Q30 77 29 64Z" fill="${INK}"/><path d="M34 71Q40.5 68 47 71Q44 75 40.5 75Q37 75 34 71Z" fill="#FF4FA3"/>`
      + `<path class="rx-tear" d="M20 60Q17 66 20 68Q23 66 20 60Z" fill="#4DA3FF" stroke="${INK}" stroke-width="1.6"/><path class="rx-tear rx-t2" d="M61 60Q58 66 61 68Q64 66 61 60Z" fill="#4DA3FF" stroke="${INK}" stroke-width="1.6"/></g>`,
    wow: body("#4DA3FF") + `<path class="rx-flap rx-open" d="M11 23L40 46L71 22" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`
      + `<circle cx="29" cy="57" r="6" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="51" cy="57" r="6" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="29" cy="57" r="2.6" fill="${INK}"/><circle cx="51" cy="57" r="2.6" fill="${INK}"/>`
      + `<ellipse class="rx-o" cx="40" cy="71" rx="5" ry="6" fill="${INK}"/>`,
    yay: body("#B892FF") + flap + `<path d="M25 59L30 54L35 59M45 59L50 54L55 59" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M30 65H51Q50 74 40.5 74Q31 74 30 65Z" fill="${INK}"/>`
      + `<g class="rx-confetti"><rect x="78" y="14" width="6" height="6" rx="1.5" fill="#FFD23F" stroke="${INK}" stroke-width="1.6"/><circle cx="90" cy="32" r="3.6" fill="#FF4FA3" stroke="${INK}" stroke-width="1.6"/><rect x="84" y="50" width="5" height="9" rx="1.5" fill="#3DDC84" stroke="${INK}" stroke-width="1.6" transform="rotate(25 86 54)"/><circle cx="70" cy="8" r="3" fill="#4DA3FF" stroke="${INK}" stroke-width="1.6"/></g>`,
    sad: `<g class="rx-droop">${body("#C9C0DC")}${flap}${dots}<path d="M31 71Q40 64 49 71" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`
      + `<path class="rx-tear" d="M50 62Q47 69 50 71Q53 69 50 62Z" fill="#4DA3FF" stroke="${INK}" stroke-width="1.6"/></g>`,
  };
  const emoji = (kind, cls="") => `<svg class="rx-e rx-${kind} ${cls}" viewBox="0 0 100 100" aria-hidden="true">${ART[kind]}</svg>`;
  const ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5Q12 17.5 15.5 14.5"/><circle cx="9" cy="10" r=".9" fill="currentColor"/><circle cx="15" cy="10" r=".9" fill="currentColor"/></svg>`;

  const cache = new Map();          // Message-ID -> {kind: [{email, name}]}
  const live = () => !!window.Live?.enabled;
  const me = () => ({email:String(Store.state.user?.email||"").toLowerCase(), name:Store.state.user?.name||""});
  const mineIn = r => { const e = me().email; for(const [k, people] of Object.entries(r||{})) if(people.some(p=>p.email===e)) return k; return ""; };

  async function load(ids){
    const need = [...new Set(ids)].filter(id => id && !cache.has(id));
    if(!need.length) return;
    if(!live()){ need.forEach(id => cache.set(id, {})); return; }
    try{ const r = await Live.request("reactions", {op:"get", ids:need.slice(0,100)}); need.forEach(id => cache.set(id, r.reactions?.[id] || {})); }
    catch(_){ /* reactions are extra: the mail still shows */ }
  }
  function draw(root, id, played){
    root.querySelectorAll(`[data-rx="${CSS.escape(id)}"]`).forEach(row => {
      const r = cache.get(id) || {}, mine = mineIn(r);
      const chips = KINDS.filter(([k]) => (r[k]||[]).length).map(([k, label]) => {
        const people = r[k].map(p => p.email===me().email ? "You" : (p.name || p.email)).join(", ");
        return `<button type="button" class="rx-chip${k===mine?" mine":""}" data-rxk="${k}" title="${esc(label)}: ${esc(people)}" aria-label="${esc(label)} by ${esc(people)}${k===mine?", tap to take back":""}">${emoji(k, k===played?"rx-play":"")}<b>${r[k].length}</b></button>`;
      }).join("");
      row.innerHTML = chips; row.hidden = !chips;
    });
  }
  async function set(root, id, kind){
    const before = JSON.parse(JSON.stringify(cache.get(id) || {})), mine = mineIn(before), next = mine===kind ? "" : kind;
    const r = JSON.parse(JSON.stringify(before)), m = me();
    for(const k of Object.keys(r)){ r[k] = r[k].filter(p => p.email!==m.email); if(!r[k].length) delete r[k]; }
    if(next) (r[next] = r[next] || []).push(m);
    cache.set(id, r); draw(root, id, next);          // shows at once; the server confirms
    if(!live()) return;
    const mailId = root.querySelector(`[data-rx="${CSS.escape(id)}"]`)?.closest("[data-mid]")?.dataset.mid || "";
    try{ const res = await Live.request("reactions", {op:"set", id, kind:next, mailId}); cache.set(id, res.reactions || {}); draw(root, id); }
    catch(e){ cache.set(id, before); draw(root, id); window.App?.toast?.(e.message || "Couldn't add the reaction. Try again."); }
  }
  let pop = null;
  function closePicker(){ if(pop){ pop.remove(); pop = null; removeEventListener("pointerdown", outside, true); removeEventListener("keydown", onKey, true); } }
  const outside = e => { if(pop && !pop.contains(e.target) && !e.target.closest("[data-mreact]")) closePicker(); };
  const onKey = e => { if(e.key === "Escape"){ e.stopPropagation(); closePicker(); } };
  function picker(root, btn, id){
    if(pop && pop.dataset.for === id){ closePicker(); return; }
    closePicker();
    const mine = mineIn(cache.get(id));
    pop = document.createElement("div"); pop.className = "rx-pop"; pop.dataset.for = id; pop.setAttribute("role", "menu"); pop.setAttribute("aria-label", "React to this mail");
    pop.innerHTML = KINDS.map(([k, label]) => `<button type="button" role="menuitemradio" aria-checked="${k===mine}" class="rx-opt${k===mine?" mine":""}" data-rxpick="${k}" title="${label}">${emoji(k)}<span>${label}</span></button>`).join("");
    document.body.appendChild(pop);
    const b = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.right - w)) + "px";
    pop.style.top = (b.top - h - 8 > 8 ? b.top - h - 8 : b.bottom + 8) + "px";
    pop.querySelectorAll("[data-rxpick]").forEach(o => o.addEventListener("click", () => { closePicker(); set(root, id, o.dataset.rxpick); }));
    pop.querySelector(".rx-opt")?.focus({preventScroll:true});
    addEventListener("pointerdown", outside, true); addEventListener("keydown", onKey, true);
  }
  /* call after the reader is drawn: fills every reaction row and wires the buttons */
  function bind(root){
    const ids = [...root.querySelectorAll("[data-rx]")].map(r => r.dataset.rx);
    ids.forEach(id => cache.has(id) && draw(root, id));
    load(ids).then(() => ids.forEach(id => draw(root, id)));
    if(root.dataset.rxBound) return; root.dataset.rxBound = "1";
    root.addEventListener("click", e => {
      const add = e.target.closest("[data-mreact]"); if(add){ e.stopPropagation(); picker(root, add, add.dataset.mreact); return; }
      const chip = e.target.closest(".rx-chip"); if(chip){ e.stopPropagation(); set(root, chip.parentElement.dataset.rx, chip.dataset.rxk); }
    });
  }
  /* "Deepak reacted Love to …": Outlook tells you when someone reacts to your mail. Checked with new mail. */
  const SAY = {like:"👍", love:"❤️", haha:"😂", wow:"😮", yay:"🎉", sad:"😢"};
  async function news(){
    if(!live()) return;
    let items = [];
    try{ items = (await Live.request("reactions", {op:"news"})).news || []; }catch(_){ return; }
    for(const n of items.slice(-3)){
      cache.delete(n.id);
      const text = `${n.name || n.email} reacted ${SAY[n.kind]||""} ${NAME[n.kind]||""} to “${n.subject || "your mail"}”`;
      const open = () => { const m = Store.state.emails.find(x => x.messageId === n.id); if(!m) return; App.ui.folder = m.folder; App.go("mail:"+m.folder); setTimeout(() => App.ui._mail?.openTab(m.id), 80); };
      if(document.hidden && "Notification" in window && Notification.permission === "granted"){
        try{ const note = new Notification(text, {icon:"/assets/icons/icon-192.png", tag:"dmail-react-"+n.id}); note.onclick = () => { window.focus(); open(); note.close(); }; }catch(_){}
      } else window.App?.toast?.(text, {label:"Open", fn:open});
    }
    if(items.length > 3) window.App?.toast?.(`${items.length - 3} more reactions to your mail`);
    const reader = document.getElementById("reader");
    if(items.length && reader) bind(reader);      // the open mail shows the new reactions
  }
  return {bind, emoji, ICON, KINDS, NAME, news, close: closePicker};
})();
window.Reactions = Reactions;
