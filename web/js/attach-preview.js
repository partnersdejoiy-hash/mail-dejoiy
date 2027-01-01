/* Gmail-style attachments: photos and PDFs show a preview card in the mail; tap one to see it full screen.
   PDFs are drawn with pdf.js, kept in /js/vendor/pdfjs and loaded only when a mail has a PDF. */
const AttachPreview = (()=>{
  const V = "4.10.38";
  const enc = encodeURIComponent;
  const ext = n => String(n||"").split(".").pop().toLowerCase();
  const kind = a => /^(png|jpe?g|gif|webp)$/.test(ext(a.name)) ? "image" : ext(a.name)==="pdf" ? "pdf" : "";
  const src = (a, inline) => a.url || (window.Live?.enabled && a.mid && a.part
    ? `/api/attachment?mid=${enc(a.mid)}&part=${enc(a.part)}&name=${enc(a.name)}${inline?"&inline=1":""}` : "");
  const size = s => { const n=+s; if(!isFinite(n)||String(s).trim()==="") return String(s||""); return n<1024?n+" B":n<1048576?Math.round(n/1024)+" KB":(n/1048576).toFixed(1)+" MB"; };
  const groups = new Map(); let next = 0;

  let pdfjs;
  const loadPdf = () => pdfjs ||= import(`/js/vendor/pdfjs/pdf.min.js?v=${V}`).then(m=>{ m.GlobalWorkerOptions.workerSrc=`/js/vendor/pdfjs/pdf.worker.min.js?v=${V}`; return m; });
  const docs = new Map();
  const openPdf = url => { if(!docs.has(url)){ const p=loadPdf().then(m=>m.getDocument({url, isEvalSupported:false}).promise); p.catch(()=>docs.delete(url)); docs.set(url,p); } return docs.get(url); };
  async function drawPage(doc, n, width){
    const page = await doc.getPage(n), base = page.getViewport({scale:1});
    const vp = page.getViewport({scale:Math.min(3, width*(devicePixelRatio||1)/base.width)});
    const c = document.createElement("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await page.render({canvasContext:c.getContext("2d"), viewport:vp}).promise;
    return c;
  }

  function html(list){
    list = list || []; if(!list.length) return "";
    if(groups.size > 200) groups.clear();
    const g = ++next; groups.set(g, list);
    return `<div class="att-grid">${list.map((a,i)=>{
      const k = kind(a), view = src(a,true), down = src(a,false), meta = `<b title="${esc(a.name)}">${esc(a.name)}</b><small>${esc(size(a.size))}</small>`;
      if(!k || !view) return down
        ? `<a class="att-card att-file" href="${esc(down)}" download><span class="att-thumb"><span class="att-ext">${esc(ext(a.name).slice(0,4).toUpperCase()||"FILE")}</span></span><span class="att-meta">${meta}</span></a>`
        : `<span class="att-card att-file"><span class="att-thumb"><span class="att-ext">${esc(ext(a.name).slice(0,4).toUpperCase()||"FILE")}</span></span><span class="att-meta">${meta}</span></span>`;
      return `<button type="button" class="att-card att-${k}" data-attg="${g}" data-att="${i}" aria-label="Preview ${esc(a.name)}">
        <span class="att-thumb">${k==="image"?`<img src="${esc(view)}" alt="" loading="lazy" decoding="async">`:`<span class="att-ext">PDF</span>`}</span>
        <span class="att-meta"><i class="att-badge att-badge-${k}">${k==="pdf"?"PDF":"IMG"}</i>${meta}</span></button>`;
    }).join("")}</div>`;
  }

  function bind(root){
    root.querySelectorAll("[data-attg]").forEach(b=>{
      if(b.dataset.bound) return; b.dataset.bound = "1";
      const list = groups.get(+b.dataset.attg), i = +b.dataset.att, a = list?.[i]; if(!a) return;
      b.addEventListener("click", ()=> view(list, i));
      if(kind(a)==="pdf"){   // draw page 1 as the card's picture once it scrolls into view
        const io = new IntersectionObserver(async es=>{
          if(!es.some(e=>e.isIntersecting)) return; io.disconnect();
          try{ const doc = await openPdf(src(a,true)), c = await drawPage(doc, 1, 200), t = b.querySelector(".att-thumb"); t.innerHTML = ""; t.appendChild(c); t.classList.add("has-page"); }catch(_){ /* keeps the PDF label */ }
        }, {rootMargin:"200px"});
        io.observe(b);
      }
    });
  }

  let open = null;
  function close(fromHistory){
    if(!open) return; const o = open; open = null;
    o.el.remove(); removeEventListener("keydown", o.key); removeEventListener("popstate", o.pop);
    document.body.classList.remove("att-viewing");
    if(!fromHistory) Back.closed();
  }
  function view(list, start){
    close(true);
    const items = list.map((a,i)=>({a,i})).filter(x=>kind(x.a) && src(x.a,true));
    let pos = Math.max(0, items.findIndex(x=>x.i===start));
    const el = document.createElement("div");
    el.className = "att-view"; el.setAttribute("role","dialog"); el.setAttribute("aria-modal","true");
    document.body.appendChild(el); document.body.classList.add("att-viewing");
    const draw = async ()=>{
      const {a} = items[pos], k = kind(a), url = src(a,true), down = src(a,false) || url, many = items.length > 1;
      el.setAttribute("aria-label", a.name);
      el.innerHTML = `<header class="att-vbar">
          <button type="button" class="att-vbtn" data-x aria-label="Close">✕</button>
          <div class="att-vname"><b>${esc(a.name)}</b><small>${esc(size(a.size))}${many?` · ${pos+1} of ${items.length}`:""}</small></div>
          <a class="att-vbtn att-vdl" href="${esc(down)}" download="${esc(a.name)}" aria-label="Download"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14"/></svg><span> Download</span></a>
        </header>
        <div class="att-vbody">${k==="image"?`<img src="${esc(url)}" alt="${esc(a.name)}">`:`<div class="att-pages"><p class="att-wait">Opening PDF…</p></div>`}</div>
        ${many?`<button type="button" class="att-nav att-prev" data-nav="-1" aria-label="Previous">‹</button><button type="button" class="att-nav att-next" data-nav="1" aria-label="Next">›</button>`:""}`;
      el.querySelector("[data-x]").onclick = ()=> close();
      el.querySelectorAll("[data-nav]").forEach(b=> b.onclick = ()=>{ pos = (pos + +b.dataset.nav + items.length) % items.length; draw(); });
      el.querySelector(".att-vbody").onclick = e=>{ if(e.target.classList.contains("att-vbody")) close(); };
      if(k==="pdf"){
        const box = el.querySelector(".att-pages"), me = items[pos];
        try{
          const doc = await openPdf(url); if(items[pos]!==me || !open) return;
          box.innerHTML = "";
          const width = Math.min(900, box.clientWidth || innerWidth - 24);
          for(let n=1; n<=Math.min(doc.numPages, 60); n++){
            const c = await drawPage(doc, n, width); if(items[pos]!==me || !open) return;
            c.className = "att-page"; box.appendChild(c);
          }
          if(doc.numPages > 60) box.insertAdjacentHTML("beforeend", `<p class="att-wait">Showing the first 60 of ${doc.numPages} pages. Download it to see the rest.</p>`);
        }catch(_){ box.innerHTML = `<p class="att-wait">This PDF can't be previewed. <a href="${esc(down)}" download>Download it</a> to open it.</p>`; }
      }
    };
    const key = e=>{ if(e.key==="Escape") close(); else if(items.length>1 && (e.key==="ArrowRight"||e.key==="ArrowLeft")){ pos=(pos+(e.key==="ArrowRight"?1:-1)+items.length)%items.length; draw(); } };
    const pop = ()=> close(true);   // the phone's back button closes the preview, not the mail
    open = {el, key, pop};
    Back.open();
    addEventListener("keydown", key); addEventListener("popstate", pop);
    draw();
  }
  return {html, bind, view, close};
})();
window.AttachPreview = AttachPreview;
