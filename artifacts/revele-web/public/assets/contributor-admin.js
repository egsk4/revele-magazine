"use strict";
(() => {
  const panel = document.getElementById("contributor-admin");
  // Publicly credited names and page references only. All delivery events come from the authenticated API.
  const roster = [{"id":"RV-01-01","name":"Veronika Solianikova","series":"Pretty Awkward","role":"Photography","pages":[6,7,8,9],"creditPage":44},{"id":"RV-01-02","name":"Aymane Hamama","series":"Beauty in Ruins","role":"Photography","pages":[10,11,12,13],"creditPage":44},{"id":"RV-01-03","name":"Erika Fernández","series":"Melancolía","role":"Photography","pages":[14,15,16,17],"creditPage":44},{"id":"RV-01-04","name":"Steef Jansen","series":"The Body Remembers","role":"Photography & creative direction","pages":[18,19,20,21,42,43],"creditPage":44},{"id":"RV-01-05","name":"Nicole Oberhofer","series":"The Unseen Self","role":"Photography, concept & creative direction","pages":[22,23,24,25],"creditPage":44},{"id":"RV-01-06","name":"Mehrdad Mosaferi","series":"Invasion","role":"Photography","pages":[26,27,28,29],"creditPage":45},{"id":"RV-01-07","name":"Sergey Borisov","series":"Between the Raindrops","role":"Photography","pages":[30,31,32,33],"creditPage":45},{"id":"RV-01-08","name":"Marco Franco","series":"Unseen Power","role":"Photography","pages":[5,34,35,36,37],"creditPage":45},{"id":"RV-01-09","name":"Mia Conolly","series":"CHAMA","role":"Photography & direction","pages":[1,2,38,39,40,41,46,47],"creditPage":45},{"id":"RV-01-10","name":"Olga Kireytseva","series":"Between the Raindrops","role":"Model, stylist & shoot organizer","pages":[30,31,32,33],"creditPage":45}];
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
      render(data.contributors,true,undefined,data);
    } catch(e) {
      if(seq!==generation||!ready())return;
      render(roster,false,e.message);
    }
  }
  function render(records,live,error,config={}) {
    const intro=node("p","Issue 01 · The First Gaze. Each pack contains HD tearsheets, a publication certificate and the relevant credits page. Files are stored privately; delivery emails use expiring links. No credentials or HD files are published.","desk-note");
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
      body.append(node("p",p.role),node("p","Pages "+p.pages.join(", ")+" · Credits "+p.creditPage,"desk-note"));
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
        const composer=node("div",null,"pack-composer");composer.hidden=true;const compose=button("Compose email",()=>{composer.hidden=!composer.hidden;if(!composer.hidden)loadComposer(p,composer);});actions.append(compose,mark);body.append(composer,label,actions,msg,node("b","Delivery history"));
        const history=node("ul",null,"pack-history");
        for(const e of p.history||[])history.append(node("li",new Date(e.createdAt).toLocaleString()+" · "+(e.status==="sent"?"Marked sent":"Reopened")+(e.note?" · "+e.note:"")));
        history.append(node("li","Prepared · "+p.preparedAt));body.append(history);
      } else body.append(node("p","Delivery history unavailable until the server reconnects.","desk-note"));
      item.append(title,body);list.append(item);
    }
    panel.replaceChildren(heading(),intro,summary);
    if(!live){const warning=node("p","Server records unavailable. The roster below is read-only. "+(error||""),"pack-error");warning.setAttribute("role","alert");panel.append(warning);}
    if(live&&config.mailConfigured===false)panel.append(node("p","Zoho Mail is not connected yet. You can prepare messages and store the private packs; sending activates once the mailbox is authorized.","pack-error"));
    if(live){
      const card=node("div",null,"pack-composer");
      card.append(node("h3","Test email · safe mode"),node("p","Send only to your configured private test inbox. No contributor files or delivery records are used.","desk-note"));
      if(!config.deliveryEnabled)card.append(node("p","Live contributor sending is locked while testing.","desk-note"));
      const content=node("div",null,"pack-body");content.hidden=true;content.style.display="none";
      card.append(button("Open test composer",()=>{content.hidden=!content.hidden;content.style.display=content.hidden?"none":"";if(!content.hidden)loadTestComposer(content);}),content);
      panel.append(card);
    }
    panel.append(list);
  }
  async function loadTestComposer(target){
    target.replaceChildren(node("p","Loading test settings…","desk-note"));
    try{
      const data=await desk.api("contributor-email-test");
      if(!ready()||!target.isConnected)return;
      const field=(name,tag,value,max)=>{const label=node("label",name),el=node(tag);el.value=value;el.maxLength=max;label.append(el);return [label,el];};
      const [subjectLabel,subject]=field("Subject","input","RÉVÈLE Issue 01 — publication email test",160);
      const [bodyLabel,body]=field("Message","textarea","Hello,\n\nThis is a test of RÉVÈLE’s contributor email system for Issue 01, The First Gaze. No contributor has been contacted and no actual publication pack is attached.\n\nRÉVÈLE Editorial",12000);
      body.rows=6;
      const preview=node("details",null,"pack-preview"),previewText=node("pre"),status=node("p",null,"desk-note");
      preview.append(node("summary","Preview test email"),previewText);
      const refresh=()=>{previewText.textContent="From: "+(data.sender||"Zoho not connected")+"\nTo: "+(data.recipient||"Test inbox not configured")+"\nSubject: [TEST] "+subject.value+"\n\n"+body.value+"\n\nTEST ONLY — no contributor files or records were accessed.";};
      subject.oninput=body.oninput=refresh;refresh();
      const send=button("Send test email",async()=>{
        if(!subject.value.trim()||!body.value.trim()){status.textContent="Enter a subject and message.";return;}
        if(!confirm("Send one test email only to "+data.recipient+"?"))return;
        send.disabled=true;status.textContent="Submitting test to Zoho…";
        try{
          const r=await desk.api("contributor-email-test","POST",{subject:subject.value.trim(),message:body.value,requestId:crypto.randomUUID(),confirmed:true});
          status.textContent=r.state==="accepted"?"Test accepted by Zoho. Check the test inbox.":r.state==="failed"?"Zoho could not send this test. Verify authorization.":"Test status uncertain. Check Zoho Sent mail before retrying.";
          if(r.state==="failed")send.disabled=false;
        }catch(e){status.textContent=e.message+" Refresh history before retrying.";}
      });
      send.disabled=!data.mailConfigured||!data.recipient;
      const history=node("ul",null,"pack-history");
      for(const e of data.history||[])history.append(node("li",new Date(e.createdAt).toLocaleString()+" · "+e.state+" · "+e.subject));
      if(!history.children.length)history.append(node("li","No test emails yet."));
      status.setAttribute("role","status");
      target.replaceChildren(node("p","To: "+(data.recipient||"Not configured"),"desk-note"),node("p","From: "+(data.sender||"Zoho not authorized"),"desk-note"),subjectLabel,bodyLabel,preview,send,status,node("b","Test history"),history);
    }catch(e){target.replaceChildren(node("p",e.message,"pack-error"),button("Retry",()=>loadTestComposer(target)));}
  }
  async function loadComposer(p, target) {
    target.replaceChildren(node("p","Loading email and file status…","desk-note"));
    const path="contributor-packs/"+encodeURIComponent(p.id);
    try {
      const data=await desk.api(path+"/email");
      if(!ready() || !target.isConnected)return;
      const title=node("h3","Publication email"),message=node("p",null,"desk-note");
      const status=node("p",data.stored?"Private pack ready ✓":data.storageAvailable?"Private pack not uploaded":"Private storage temporarily unavailable","desk-note");
      const input=(label,type,value,max)=>{
        const wrap=node("label",label),field=node(type);
        field.value=value;field.maxLength=max;wrap.append(field);return [wrap,field];
      };
      const [toLabel,to]=input("To — verify recipient","input","",254);to.type="email";to.autocomplete="off";
      const contact=node("select");contact.setAttribute("aria-label","Accepted submission suggestions");
      contact.append(node("option","Choose a verified submission contact"));
      for(const c of data.contacts||[]){const o=node("option",c.name+" · "+c.series+" · "+c.email);o.value=c.email;contact.append(o);}
      contact.onchange=()=>{if(contact.selectedIndex>0)to.value=contact.value;};
      const [subjectLabel,subject]=input("Subject","input","Your RÉVÈLE Issue 01 publication pack — "+p.series,180);
      const [messageLabel,body]=input("Message","textarea","Dear "+p.name+",\n\nIt is a pleasure to share your contribution to RÉVÈLE’s inaugural issue, The First Gaze. Thank you for trusting us with "+p.series+" and for being part of the beginning of our publication.\n\nYour HD tearsheets, certificate of publication and creative credits are included below. You can also read the complete issue free at revelemagazine.com.\n\nWith appreciation,\nEbrahim Kassem\nFounder & Editor-in-Chief, RÉVÈLE",12000);
      body.rows=10;
      const preview=node("details",null,"pack-preview"),previewText=node("pre");
      preview.append(node("summary","Preview email"),previewText);
      const refreshPreview=()=>{previewText.textContent="From: "+(data.sender||"Zoho mailbox not connected")+"\nTo: "+to.value+"\nSubject: "+subject.value+"\n\n"+body.value+"\n\n[Private download link — valid for seven days]";};
      for(const f of [to,subject,body,contact])f.addEventListener("input",refreshPreview);
      contact.addEventListener("change",refreshPreview);refreshPreview();
      let busy=false;
      const send=button("Send via Zoho",async()=>{
        if(busy)return;
        if(!to.checkValidity()||!to.value||!subject.value.trim()||!body.value.trim()){message.textContent="Complete the recipient, subject and message.";return;}
        if(!confirm("Send this email and "+p.name+"’s private publication pack to "+to.value+"?"))return;
        busy=true;send.disabled=true;message.textContent="Submitting to Zoho…";
        try{
          const requestId=crypto.randomUUID();
          const result=await desk.api(path+"/email","POST",{to:to.value.trim(),subject:subject.value.trim(),message:body.value,requestId,confirmed:true});
          message.textContent=result.state==="accepted"?"Accepted by Zoho Mail. Inbox delivery is not verified.":result.state==="failed"?"Zoho rejected or could not authorize the email. No confirmed send.": "Delivery state uncertain. Check Zoho Sent mail before retrying.";
          if(result.state==="accepted"){send.textContent="Accepted by Zoho ✓";}
          else if(result.state==="failed"){busy=false;send.disabled=false;}
          // Pending/unknown remains disabled to avoid a duplicate.
        }catch(e){message.textContent=e.message+" Check delivery history before retrying.";}
      });
      send.disabled=!data.stored||!data.mailConfigured||!data.deliveryEnabled;
      const upload=node("input");upload.type="file";upload.accept=".zip,application/zip";
      const uploadLabel=node("label","Store corrected ZIP privately (one-time)");uploadLabel.append(upload);
      const uploadButton=button("Upload private pack",async()=>{
        const file=upload.files?.[0];if(!file||!file.name.toLowerCase().endsWith(".zip")){message.textContent="Choose a ZIP file.";return;}
        if(file.size>25*1024*1024){message.textContent="The ZIP exceeds 25 MB.";return;}
        if(!confirm("Confirm this ZIP contains only the corrected publication pack for "+p.name+"."))return;
        uploadButton.disabled=true;message.textContent="Uploading to private storage…";
        try{
          const {uploadUrl}=await desk.api(path+"/upload","POST",{bytes:file.size,confirmed:true});
          const response=await fetch(uploadUrl,{method:"PUT",headers:{"Content-Type":"application/zip"},body:file,signal:AbortSignal.timeout(120000)});
          if(!response.ok)throw Error("Private upload failed.");
          await loadComposer(p,target);
        }catch(e){message.textContent=e.message;uploadButton.disabled=false;}
      });
      const logs=node("ul",null,"pack-history");
      for(const event of data.history||[])logs.append(node("li",new Date(event.createdAt).toLocaleString()+" · "+event.state+" · "+event.recipient+" · "+event.subject));
      if(!logs.children.length)logs.append(node("li","No email records yet."));
      target.replaceChildren(title,status);
      if(!data.stored&&data.storageAvailable)target.append(uploadLabel,uploadButton);
      target.append(node("p","From: "+(data.sender||"Zoho Mail not connected"),"desk-note"),contact,toLabel,subjectLabel,messageLabel,preview,send,message,node("b","Email history"),logs);
      if(!data.deliveryEnabled)target.append(node("p","Live contributor sending is locked while testing.","desk-note"));
      message.setAttribute("role","status");
    }catch(e){target.replaceChildren(node("p","Email workspace unavailable: "+e.message,"pack-error"),button("Retry",()=>loadComposer(p,target)));}
  }
  window.contributorDesk={open,clear(){generation++;selected.clear();panel.replaceChildren();}};
})();
