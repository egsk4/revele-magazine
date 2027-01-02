/* Issue 02 workspace uses the existing authenticated settings and submissions APIs.
 * It never changes old submission issue labels and never sends contributor data externally. */
(() => {
  "use strict";
  const statuses = ["received","reviewing","shortlist","accepted","declined","published"];
  function issueKey(value) {
    const label = String(value || "").trim();
    if (/^issue\s*0?1(?:\s|[—–:-]|$)/i.test(label) || /^the first gaze$/i.test(label)) return "01";
    if (/^issue\s*0?2(?:\s|[—–:-]|$)/i.test(label) || /^second skin$/i.test(label)) return "02";
    return "other";
  }
  function syncPublic(state, site) {
    const current = issueKey(site?.issue) === "02";
    const isOpen = state === "open" && current;
    const text = isOpen ? "Issue 02 · Submissions open" : current ? "Issue 02 · Submissions closed" : "Issue 02 · In development";
    document.querySelectorAll("[data-issue02-state]").forEach(node => node.textContent = text);
    document.querySelectorAll("[data-issue02-note]").forEach(node => {
      node.textContent = isOpen ? "The submission window is open. Review the guidelines before sending your series." :
        "Our next submission window will be announced. The full inaugural issue remains available.";
    });
    document.querySelectorAll(".secondskin-submit").forEach(node => node.hidden = !isOpen);
  }
  function counts(rows) {
    const result = {total:rows.length};
    statuses.forEach(s => result[s]=0);
    for(const row of rows) {
      const status = row.status || "received";
      if(statuses.includes(status)) result[status]++;
    }
    return result;
  }
  function updateStats(rows) {
    const c=counts(rows);
    for(const name of ["total",...statuses]) {
      const node=document.getElementById("st-"+name);
      if(node) node.textContent=c[name];
    }
  }
  function element(tag,text,cls) {
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  }
  function review(issue) {
    document.getElementById("inbox-issue").value=issue;
    document.getElementById("admin-search").value="";
    document.getElementById("inbox-view").value="";
    setFilter("",false);
    showDesk("inbox");
  }
  const card=(issue,title,tag,status,description)=>{
    const box=element("article",null,"issues-card");
    box.append(element("span",tag,"issue-label"),element("h3",title),element("p",status,"issue02-state"),element("p",description,"desk-note"));
    const totals=element("p","Loading review totals…","issue-totals");
    totals.dataset.issueTotals=issue;box.append(totals,desk.button("Review Issue "+issue,()=>review(issue)));
    return box;
  };
  let sequence=0,busy=false;
  async function open() {
    const root=document.getElementById("issues-admin");
    if(!root || !adminToken) return;
    const request=++sequence,session=adminToken;
    const live=publication.live;
    const configured=issueKey(live?.site?.issue)==="02";
    const callOpen=configured && publication.isOpen();
    const grid=element("div",null,"issues-grid");
    grid.append(card("01","The First Gaze","Published / Issue 01","Archive · digital and print","The inaugural issue. Existing editorial decisions, reader, credits, and print edition are preserved."),
      card("02","Second Skin","In development / Issue 02",callOpen?"Submissions open":configured?"Call prepared · closed":"Creative direction approved · call not activated","The body, the garment, the persona. Review the next issue separately."));
    const controls=element("div",null,"issues-controls");
    controls.append(element("h3","Issue 02 — submission window"),
      element("p","Preparing the call saves the issue label and closes submissions. Opening requires a confirmed future deadline and explicitly approved guidelines. The first issue's submissions remain unchanged.","desk-note"));
    const deadline=document.createElement("input");deadline.type="datetime-local";deadline.setAttribute("aria-label","Issue 02 submission deadline");
    if(configured && live?.deadline){const d=new Date(live.deadline);deadline.value=new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
    const lab=element("label","Deadline · "+Intl.DateTimeFormat().resolvedOptions().timeZone);lab.append(deadline);controls.append(lab);
    const approve=document.createElement("input");approve.type="checkbox";
    const check=element("label",null,"ck");check.append(approve,document.createTextNode(" I have approved the final eligibility, guidelines, rights and deadline."));controls.append(check);
    const feedback=element("p","","desk-note");feedback.setAttribute("role","status");
    const buttons=element("div",null,"tool-line");
    async function change(mode) {
      if(busy) return;
      if(document.querySelector(".desk-tabs.dirty")) {feedback.textContent="Publish or discard your unsaved Website draft before changing the call.";return;}
      const date=deadline.value?new Date(deadline.value):null;
      if(mode==="open" && (!approve.checked||!date||!Number.isFinite(+date)||+date<=publication.now())){
        feedback.textContent="Approve the terms and choose a future deadline first.";return;
      }
      const question=mode==="open"?"Open submissions for Issue 02 — Second Skin?":mode==="close"?"Close Issue 02 submissions now?":"Prepare Issue 02 with submissions closed?";
      if(!confirm(question))return;
      busy=true;controls.inert=true;
      try {
        if(!await publication.load() || session!==adminToken)return;
        const cfg=publication.live;
        if(!cfg||!Number.isInteger(cfg.revision))throw Error("Could not verify current website settings.");
        const hidden=new Set(cfg.hiddenPages);
        if(mode==="open"){hidden.delete("submit");hidden.delete("opencall");}
        else hidden.add("submit");
        const saved=await desk.api("settings","PATCH",{
          site:{...cfg.site,issue:"Issue 02",title:"Second Skin"},
          deadline:mode==="open"?date.toISOString():mode==="close"?cfg.deadline:null,
          hiddenPages:[...hidden],revision:cfg.revision
        });
        if(session!==adminToken)return;
        publication.use(saved);
        say(mode==="open"?"Issue 02 submissions are open.":"Issue 02 saved. Submissions are closed.");
        if(activeDesk==="issues")open();
      }catch(err){
        if(session===adminToken){feedback.textContent=err.message||"Could not confirm the settings update. Reload before retrying.";}
      }finally{busy=false;controls.inert=false;}
    }
    const prepare=desk.button("Prepare closed call",()=>change("prepare"));
    const launch=desk.button("Open submissions",()=>change("open"),"tool");
    const close=desk.button("Close submissions",()=>change("close"),"tool");
    if(callOpen)prepare.disabled=true;
    if(!configured)close.disabled=true;
    launch.disabled=!live;
    buttons.append(prepare,launch,close);controls.append(buttons,feedback);
    const archive=element("p","Other or unassigned legacy labels are available in the inbox filter. No records are moved automatically.","desk-note");
    root.replaceChildren(desk.heading("Issues","Editorial planning"),grid,controls,archive);
    try {
      const data=await desk.api("subs");
      if(request!==sequence||session!==adminToken||activeDesk!=="issues")return;
      const rows=Array.isArray(data.submissions)?data.submissions:[];
      for(const id of ["01","02"]){
        const c=counts(rows.filter(row=>issueKey(row.issue)===id));
        root.querySelector('[data-issue-totals="'+id+'"]').textContent=c.total+" submissions · "+c.reviewing+" reviewing · "+c.accepted+" accepted · "+c.published+" published";
      }
    }catch {
      if(request!==sequence||session!==adminToken)return;
      root.querySelectorAll("[data-issue-totals]").forEach(n=>n.textContent="Server totals unavailable. Refresh to retry.");
    }
  }
  window.issueDesk=Object.freeze({issueKey,counts,syncPublic,updateStats,open});
})();
