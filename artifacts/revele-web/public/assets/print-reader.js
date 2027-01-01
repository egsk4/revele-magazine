"use strict";
(() => {
  const titles=["Cover","Cover editorial","Contents","Editor’s letter","Portrait","Pretty Awkward","Pretty Awkward","Pretty Awkward","Pretty Awkward","Beauty in Ruins","Beauty in Ruins","Beauty in Ruins","Beauty in Ruins","Melancolía","Melancolía","Melancolía","Melancolía","The Body Remembers","The Body Remembers","The Body Remembers","The Body Remembers","The Unseen Self","The Unseen Self","The Unseen Self","The Unseen Self","Invasion","Invasion","Invasion","Invasion","Between the Raindrops","Between the Raindrops","Between the Raindrops","Between the Raindrops","Unseen Power","Unseen Power","Unseen Power","Unseen Power","CHAMA","CHAMA","CHAMA","CHAMA","Behind the lens","Behind the lens","Creative credits","Creative credits","Closing editorial","Closing editorial","Back cover"];
  const pages=titles.map((title,i)=>({title,src:i===0?"/assets/issue-01-print-cover.jpg":"/assets/issue-01-preview/page-"+String(i+1).padStart(2,"0")+(i<8?".jpg":".webp")+([27,43].includes(i)?"?v=credits-final":([2,25,44].includes(i)?"?v=invasion":""))}));
  const last=pages.length-1;
  const mobile=matchMedia("(max-width:700px)");
  const $=id=>document.getElementById(id);
  const stage=$("stage"), thumbs=$("thumbnails"), view=$("reader-viewport"), index=$("preview-index"), layout=$("layout"), zoom=$("zoom"), fs=$("fullscreen"), indexToggle=$("index-toggle");
  const prev=$("previous"), next=$("next"), position=$("position"), error=$("error"), reader=document.querySelector(".reader");
  let current=0, mode="auto", enlarged=false, start=null;
  const isSingle=()=>mode==="single"||(mode==="auto"&&mobile.matches);
  const makeImage=(i,thumbnail=false)=>{
    const img=document.createElement("img");
    img.alt=thumbnail?"":"Page "+(i+1)+" — "+pages[i].title;
    img.width=i===0?771:1063;img.height=i===0?1000:1375;
    img.decoding="async";
    if(thumbnail)img.loading="lazy";
    else img.addEventListener("error",()=>{if(img.isConnected)error.hidden=false});
    img.src=pages[i].src;return img;
  };
  const buttons=pages.map((p,i)=>{
    const b=document.createElement("button");b.type="button";
    b.setAttribute("aria-label","Page "+(i+1)+" — "+p.title);
    b.append(makeImage(i,true),document.createTextNode(String(i+1)));
    b.addEventListener("click",()=>show(i));thumbs.append(b);return b;
  });
  function firstIndex(i){return isSingle()||i===0||i===last?i:i%2===0?i-1:i}
  function shown(){return !isSingle()&&current>0&&current<last?[current,current+1]:[current]}
  function show(i,{hash=true,reset=true}={}){
    current=firstIndex(Math.max(0,Math.min(pages.length-1,i)));
    const list=shown();error.hidden=true;
    stage.classList.toggle("spread",list.length===2);
    stage.replaceChildren(...list.map(i=>makeImage(i)));
    position.textContent=list.length===2?"Pages "+(list[0]+1)+"–"+(list[1]+1)+" of "+pages.length:"Page "+(current+1)+" of "+pages.length;
    prev.disabled=current===0;next.disabled=list.at(-1)===last;
    layout.textContent=isSingle()?"Two pages":"Single page";
    layout.setAttribute("aria-pressed",String(isSingle()));
    for(let n=0;n<buttons.length;n++){
      if(list.includes(n))buttons[n].setAttribute("aria-current","page");else buttons[n].removeAttribute("aria-current");
    }
    index.querySelectorAll("[data-page]").forEach(a=>{if(list.includes(Number(a.dataset.page)-1))a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
    const selected=buttons[list[0]]; if(selected.offsetLeft < thumbs.scrollLeft || selected.offsetLeft+selected.offsetWidth > thumbs.scrollLeft+thumbs.clientWidth) thumbs.scrollLeft=selected.offsetLeft-thumbs.offsetLeft-12;
    if(hash)history.replaceState(null,"","#page-"+(current+1));
    if(reset){view.scrollLeft=0;view.scrollTop=0}
  }
  const fromHash=()=>{const m=location.hash.match(/^#page-(\d{1,2})$/);return m?Number(m[1])-1:0};
  prev.addEventListener("click",()=>show(current-1));
  next.addEventListener("click",()=>show(shown().at(-1)+1));
  $("retry").addEventListener("click",()=>show(current));
  indexToggle.addEventListener("click",()=>{index.hidden=!index.hidden;indexToggle.setAttribute("aria-expanded",String(!index.hidden))});
  document.querySelectorAll("[data-page]").forEach(a=>a.addEventListener("click",e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();const n=Number(a.dataset.page)-1;
    if(!index.contains(a))reader.scrollIntoView({block:"start"});
    index.hidden=true;indexToggle.setAttribute("aria-expanded","false");show(n);
  }));
  layout.addEventListener("click",()=>{mode=isSingle()?"spread":"single";show(current)});
  zoom.addEventListener("click",()=>{enlarged=!enlarged;view.classList.toggle("zoomed",enlarged);zoom.textContent=enlarged?"Fit page":"Zoom in";zoom.setAttribute("aria-pressed",String(enlarged));view.scrollLeft=0;view.scrollTop=0});
  if(document.fullscreenEnabled&&reader.requestFullscreen){
    fs.hidden=false;
    fs.addEventListener("click",async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await reader.requestFullscreen()}catch{fs.hidden=true}});
    document.addEventListener("fullscreenchange",()=>{fs.textContent=document.fullscreenElement?"Exit full screen":"Full screen"});
  }
  mobile.addEventListener("change",()=>{if(mode==="auto")show(current)});
  addEventListener("hashchange",()=>show(fromHash(),{hash:false}));
  stage.addEventListener("pointerdown",e=>{if(e.pointerType==="touch"&&!enlarged)start={x:e.clientX,y:e.clientY};});
  stage.addEventListener("pointerup",e=>{if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;start=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5){if(dx<0&&!next.disabled)next.click();if(dx>0&&!prev.disabled)prev.click()}});
  stage.addEventListener("pointercancel",()=>{start=null});
  document.addEventListener("keydown",e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||enlarged)return;
    if(e.key==="ArrowRight"&&!next.disabled){e.preventDefault();next.click()}
    if(e.key==="ArrowLeft"&&!prev.disabled){e.preventDefault();prev.click()}
  });
  show(fromHash(),{hash:false});
})();

