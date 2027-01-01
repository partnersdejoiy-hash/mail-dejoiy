/* ============ Dejoiy Mail — profile.js : profile photos, avatars and signature images ============ */
(function(){
"use strict";

const hue = text => [...String(text||"?")].reduce((n,c)=>n+c.charCodeAt(0),0)%360;
const readFile = file => new Promise((resolve,reject)=>{
  const reader=new FileReader(); reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(new Error("Could not read that file. Choose it again.")); reader.readAsDataURL(file);
});
const loadImage = src => new Promise((resolve,reject)=>{
  const img=new Image(); img.onload=()=>resolve(img);
  img.onerror=()=>reject(new Error("That file is not an image Dmail can use.")); img.src=src;
});

/* Joi, DEJOIY's AI buddy: her mailbox always has her animated picture and an "AI" note.
   Keep in step with JOI_MAILBOXES on the server. */
const NO_LOGO=new Set();
const JOI = new Set(["joi-ai@mail.dejoiy.com"]);
// Joi waves in her picture; people who ask their device for less motion get the still one
const JOI_PHOTO = matchMedia("(prefers-reduced-motion:reduce)").matches ? "/assets/brand/joi-profile.png?v=9" : "/assets/brand/joi-profile.webp?v=10";

const Profile = {
  isJoi(email){ return JOI.has(String(email||"").toLowerCase()); },
  /* Photo address for a mailbox, or "" when it has none (initials are shown instead). Signed-in
     mailboxes see their colleagues' photos; the demo only knows your own. */
  photo(email){
    const key=String(email||"").toLowerCase(); if(!key) return "";
    if(JOI.has(key)) return JOI_PHOTO;  // Joi always looks like her letters, even if her mailbox has an old upload
    if(window.Live?.enabled){ const v=Live.avatars?.[key]; if(v) return `/api/avatar?email=${encodeURIComponent(key)}&v=${v}`; }
    if(window.Live?.enabled) return "";
    return key===String(Store.state.user.email||"").toLowerCase() ? (Store.state.prefs.avatar||"") : "";
  },
  /* brand: the sender's domain when the mail server verified the message really came from it (m.verified).
     Only then is an outside sender's own photo (Gravatar) or company logo (BIMI) shown instead of initials, like
     Gmail: a forged sender never borrows someone's face. Mail marked as spam or phishing passes no brand. */
  avatar(email, name, cls, brand){
    const url=this.photo(email), key=String(email||"").toLowerCase();
    const dot = window.Presence ? Presence.dot(email) : "";
    // a colleague (same company as you) shows their Dejoiy / Shine photo even before the list knew they had one
    const mate = !url && window.Live?.enabled && brand!==false && this.colleague(key);
    const ask = key && !NO_LOGO.has(key) && (brand || mate);
    return url ? `<span class="${cls} has-photo pres-host" aria-hidden="true"><img src="${esc(url)}" alt="" loading="lazy">${dot}</span>`
      : `<span class="${cls} pres-host" aria-hidden="true" style="--h:${hue(email||name)}"${ask?` data-sender="${esc(key)}" data-brand="${esc(brand||"")}"${mate?' data-mate="1"':""}`:""}><span class="av-initials">${esc(initials(name||email||"?"))}</span>${dot}</span>`;
  },
  /* same company: the part after @ matches yours, or one is a sub-domain of the other (corp.dejoiy.com and dejoiy.com) */
  colleague(key){
    const mine=String(window.Store?.state?.user?.email||"").toLowerCase().split("@")[1], theirs=String(key||"").split("@")[1];
    if(!mine||!theirs) return false;
    const base=d=>d.split(".").slice(-2).join(".");
    return base(mine)===base(theirs);
  },
  /* Swap initials for the sender's photo or logo where one exists. Senders without one are remembered, so they're asked once.
     No lazy loading: a lazy image that is not on the page yet never loads. */
  brandLogos(root){
    if(!window.Live?.enabled) return;
    root.querySelectorAll("[data-sender]").forEach(el=>{ const email=el.dataset.sender, domain=el.dataset.brand; el.removeAttribute("data-sender");
      if(NO_LOGO.has(email)) return;
      const img=new Image(); img.alt="";
      const mate=el.dataset.mate==="1"; el.removeAttribute("data-mate");
      img.onload=()=>{ const initialsEl=el.querySelector(".av-initials"); if(initialsEl) initialsEl.replaceWith(img); el.classList.add("has-photo"); if(!mate){ el.classList.add("is-brand"); el.title="Verified sender: "+domain; } };
      img.onerror=()=>NO_LOGO.add(email);
      img.src=(mate?"/api/avatar?email=":"/api/sender-photo?email=")+encodeURIComponent(email); });
  },

  /* Profile photos are cropped to a centred square and kept small, so lists stay fast. */
  async setPhoto(file){
    const image = file ? await this.square(file, 256) : "";
    if(window.Live?.enabled){
      const result=await Live.request("avatar",{image}), key=Store.state.user.email.toLowerCase();
      Live.avatars={...(Live.avatars||{})};
      if(result.version) Live.avatars[key]=result.version; else delete Live.avatars[key];
    } else { Store.state.prefs.avatar=image; Store.save(); }
    App.refreshNav();
  },
  async square(file, size){
    if(!/^image\//.test(file.type)) throw new Error("Choose a photo (JPG, PNG or WebP).");
    const img=await loadImage(await readFile(file)), side=Math.min(img.naturalWidth,img.naturalHeight);
    const canvas=document.createElement("canvas"); canvas.width=canvas.height=size;
    const ctx=canvas.getContext("2d"); ctx.fillStyle="#fff"; ctx.fillRect(0,0,size,size);
    ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,size,size);
    return canvas.toDataURL("image/jpeg",.88);
  },

  /* Signature images are scaled down and hosted on the mail server, because Gmail and most
     mail apps do not show images embedded inside a message. */
  async signatureImage(file){
    if(!/^image\/(png|jpeg|gif)$/.test(file.type)) throw new Error("Use a PNG, JPG or GIF image for your signature.");
    let image=await readFile(file); const img=await loadImage(image), max=600;
    if(img.naturalWidth>max && file.type!=="image/gif"){
      const canvas=document.createElement("canvas"); canvas.width=max; canvas.height=Math.round(img.naturalHeight*max/img.naturalWidth);
      canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
      image=canvas.toDataURL(file.type==="image/png"?"image/png":"image/jpeg",.9);
    }
    const url = window.Live?.enabled ? (await Live.request("signature-image",{image})).url : image;
    return {url, width:Math.min(img.naturalWidth,300)};
  },
  /* The formatted signature when there is one, else the plain-text one as HTML. */
  signatureHtml(){
    const u=Store.state.user;
    return u.signatureHtml || (u.signature ? esc(u.signature).replace(/\n/g,"<br>") : "");
  }
};

window.Profile = Profile;
})();
