"use strict";
(() => {
  const titles=["Cover","Cover editorial","Contents","Editor’s letter","Portrait","Pretty Awkward — opening","Pretty Awkward — portrait","Pretty Awkward — detail"];
  const pages=titles.map((title,i)=>({title,src:i===0?"/assets/issue-01-print-cover.jpg":"/assets/issue-01-preview/page-"+String(i+1).padStart(2,"0")+".jpg"}));
  const mobile=matchMedia("(max-width:700px)");
  const stage=document.getElementById("stage"), thumbs=document.getElementById("thumbnails");
  const prev=document.getElementById("previous"), next=document.getElementById("next"), position=document.getElementById("position"), error=document.getElementById("error");
  let current=0;
  const makeImage=(i,thumbnail=false)=>{
    const img=document.createElement("img");
    img.src=pages[i].src;img.alt=thumbnail?"":"Page "+(i+1)+" — "+pages[i].title;
    img.width=850;img.height=1100;
    if(thumbnail){img.loading="lazy";img.decoding="async"}
    else {img.addEventListener("error",()=>{if(img.isConnected)error.hidden=false})}
    return img;
  };
  const buttons=pages.map((p,i)=>{
    const button=document.createElement("button");button.type="button";
    button.setAttribute("aria-label","Page "+(i+1)+" — "+p.title);
    button.append(makeImage(i,true),document.createTextNode(String(i+1)));
    button.addEventListener("click",()=>show(i));thumbs.append(button);return button;
  });
  function firstIndex(i){return mobile.matches||i===0||i===7?i:i%2===0?i-1:i}
  function shown(){return !mobile.matches&&current>0&&current<7?[current,current+1]:[current]}
  function show(i){
    current=firstIndex(Math.max(0,Math.min(pages.length-1,i)));
    const list=shown();error.hidden=true;
    stage.classList.toggle("spread",list.length===2);
    stage.replaceChildren(...list.map(i=>makeImage(i)));
    position.textContent=list.length===2?"Pages "+(list[0]+1)+"–"+(list[1]+1)+" of 8":"Page "+(current+1)+" of 8";
    prev.disabled=current===0;next.disabled=list[list.length-1]===7;
    for(let n=0;n<buttons.length;n++){
      if(list.includes(n))buttons[n].setAttribute("aria-current","page");else buttons[n].removeAttribute("aria-current");
    }
  }
  prev.addEventListener("click",()=>show(current-1));
  next.addEventListener("click",()=>show(shown().at(-1)+1));
  document.getElementById("retry").addEventListener("click",()=>show(current));
  mobile.addEventListener("change",()=>show(current));
  document.addEventListener("keydown",e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
    if(e.key==="ArrowRight"&&!next.disabled){e.preventDefault();next.click()}
    if(e.key==="ArrowLeft"&&!prev.disabled){e.preventDefault();prev.click()}
  });
  show(0);
})();
