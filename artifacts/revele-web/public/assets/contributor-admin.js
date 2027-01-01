"use strict";
(() => {
  const panel = document.getElementById("contributor-admin");
  // Publicly credited names and page references only. All delivery events come from the authenticated API.
  const roster = [{"id":"RV-01-01","name":"Veronika Solianikova","series":"Pretty Awkward","role":"Photography","pages":[6,7,8,9],"creditPage":44,"pack":"REVELE_Issue01_Contributor_01_veronika-solianikova.zip"},{"id":"RV-01-02","name":"Aymane Hamama","series":"Beauty in Ruins","role":"Photography","pages":[10,11,12,13],"creditPage":44,"pack":"REVELE_Issue01_Contributor_02_aymane-hamama.zip"},{"id":"RV-01-03","name":"Erika Fernández","series":"Melancolía","role":"Photography","pages":[14,15,16,17],"creditPage":44,"pack":"REVELE_Issue01_Contributor_03_erika-fernández.zip"},{"id":"RV-01-04","name":"Steef Jansen","series":"The Body Remembers","role":"Photography & creative direction","pages":[18,19,20,21,42,43],"creditPage":44,"pack":"REVELE_Issue01_Contributor_04_steef-jansen.zip"},{"id":"RV-01-05","name":"Nicole Oberhofer","series":"The Unseen Self","role":"Photography, concept & creative direction","pages":[22,23,24,25],"creditPage":44,"pack":"REVELE_Issue01_Contributor_05_nicole-oberhofer.zip"},{"id":"RV-01-06","name":"Mehrdad Mosaferi","series":"Tide","role":"Photography","pages":[26,27,28,29],"creditPage":45,"pack":"REVELE_Issue01_Contributor_06_mehrdad-mosaferi.zip"},{"id":"RV-01-07","name":"Sergey Borisov","series":"Between the Raindrops","role":"Photography","pages":[30,31,32,33],"creditPage":45,"pack":"REVELE_Issue01_Contributor_07_sergey-borisov.zip"},{"id":"RV-01-08","name":"Marco Franco","series":"Unseen Power","role":"Photography","pages":[5,34,35,36,37],"creditPage":45,"pack":"REVELE_Issue01_Contributor_08_marco-franco.zip"},{"id":"RV-01-09","name":"Mia Conolly","series":"CHAMA","role":"Photography & direction","pages":[1,2,38,39,40,41,46,47],"creditPage":45,"pack":"REVELE_Issue01_Contributor_09_mia-conolly.zip"},{"id":"RV-01-10","name":"Olga Kireytseva","series":"Between the Raindrops","role":"Model, stylist & shoot organizer","pages":[30,31,32,33],"creditPage":45,"pack":"REVELE_Issue01_Contributor_10_olga-kireytseva.zip"}];
  let generation=0, selected=new Set();
  const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  const button=(label,callback)=>{const b=node("button",label,"tool");b.type="button";b.onclick=callback;return b;};
  const heading=()=>{const h=node("div",null,"split-head");h.append(node("h2","Contributor packs","desk-heading"),button("Refresh",open));return h;};
  const ready=()=>Boolean(adminToken)&&activeDesk==="contributors";
  async function open() {
    const seq=++generation;
    panel.replaceChildren(heading(),node("p","Loading secure delivery records…","desk-note"));
    try {
      let data;
      try { data=await desk.api("contributor-packs"); }
      catch(e) { if(e.status!==404)throw e; data=await desk.api("print-edition"); }
      if(seq!==generation||!ready())return;
      if(!Array.isArray(data.contributors)||data.contributors.length!==roster.length)throw Error("Delivery records have not synced yet.");
      render(data.contributors,true);
    } catch(e) {
      if(seq!==generation||!ready())return;
      render(roster,false,e.message);
    }
  }
  function render(records,live,error) {
    const intro=node("p","Issue 01 · The First Gaze. Each pack contains HD tearsheets, a publication certificate and the relevant credits page. Original ZIP files remain in your private Library.","desk-note");
    const summary=node("div",null,"pack-summary");
    const sent=records.filter(p=>p.status==="sent").length;
    for(const [value,label] of [[records.length,"Packs"],[live?records.length-sent:"—","Prepared"],[live?sent:"—","Sent"]]){
      const cell=node("div");cell.append(node("strong",String(value)),node("small",label));summary.append(cell);
    }
    const list=node("div",null,"pack-list");
    for(const p of records){
      const item=node("details",null,"pack-item");item.open=selected.has(p.id);
      item.ontoggle=()=>{if(item.open)selected.add(p.id);else selected.delete(p.id);};
      const title=node("summary"), label=node("div");
      label.append(node("b",p.name),node("small",p.series+" · "+p.id));
      title.append(label,node("span",!live?"Not synced":p.status==="sent"?"Sent ✓":"Prepared","pack-state "+(!live?"unavailable":p.status)));
      const body=node("div",null,"pack-body");
      body.append(node("p",p.role),node("p","Pages "+p.pages.join(", ")+" · Credits "+p.creditPage,"desk-note"),node("p",p.pack,"desk-note"));
      if(live){
        const label=node("label","Delivery note (optional)"),input=node("input");
        input.maxLength=300;input.placeholder="e.g. Sent by email";label.append(input);
        const actions=node("div",null,"pack-actions"),msg=node("p",null,"desk-note");msg.setAttribute("role","status");
        const mark=button(p.status==="sent"?"Reopen delivery":"Record as sent",async()=>{
          const status=p.status==="sent"?"prepared":"sent";
          if(!confirm(status==="sent"?"Confirm you have actually sent this contributor’s files. This only logs the delivery; it does not send an email.":"Return this pack to prepared status?"))return;
          mark.disabled=true;msg.textContent="Saving…";
          try {await desk.api("print-edition/contributors/"+encodeURIComponent(p.id),"POST",{status,note:input.value.trim()}); if(ready())await open();}
          catch(e){mark.disabled=false;msg.textContent=e.message;}
        });
        actions.append(mark);body.append(label,actions,msg,node("b","Delivery history"));
        const history=node("ul",null,"pack-history");
        for(const e of p.history||[])history.append(node("li",new Date(e.createdAt).toLocaleString()+" · "+(e.status==="sent"?"Marked sent":"Reopened")+(e.note?" · "+e.note:"")));
        history.append(node("li","Prepared · "+p.preparedAt));body.append(history);
      } else body.append(node("p","Delivery history unavailable until the server reconnects.","desk-note"));
      item.append(title,body);list.append(item);
    }
    panel.replaceChildren(heading(),intro,summary);
    if(!live){const warning=node("p","Server records unavailable. The roster below is read-only. "+(error||""),"pack-error");warning.setAttribute("role","alert");panel.append(warning);}
    panel.append(list);
  }
  window.contributorDesk={open,clear(){generation++;selected.clear();panel.replaceChildren();}};
})();