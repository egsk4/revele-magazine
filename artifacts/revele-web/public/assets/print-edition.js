"use strict";
(() => {
  const panel = document.getElementById("print-admin");
  const storefronts = [...document.querySelectorAll(".print-edition")];
  const dashboard = "https://www.peecho.com/dashboard/applications/publication/edit?publicationId=2549464";
  const checkout = "https://www.peecho.com/print/en/2549464";
  let generation = 0;
  const node = (tag, text, cls) => {
    const x = document.createElement(tag);
    if (text != null) x.textContent = text;
    if (cls) x.className = cls;
    return x;
  };
  const link = (label, href) => {
    const a = node("a", label, "btn btn-ghost");
    a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; return a;
  };
  const button = (label, callback) => {
    const b = node("button",label,"btn btn-ghost");
    b.type = "button"; b.onclick = callback; return b;
  };
  async function publicLoad() {
    try {
      const response = await fetch(API + "/api/print-edition", {cache:"no-store"});
      if (!response.ok) throw Error();
      const enabled = (await response.json()).enabled === true;
      storefronts.forEach(card => {card.hidden=false;card.querySelectorAll("[data-print-checkout],[data-print-price]").forEach(el=>{el.hidden=!enabled;el.style.display=enabled?"":"none"});});
    } catch { storefronts.forEach(card => {card.hidden=false;card.querySelectorAll("[data-print-checkout],[data-print-price]").forEach(el=>{el.hidden=true;el.style.display="none"});}); }
  }
  async function open() {
    const current = ++generation;
    panel.replaceChildren(node("h2","Print edition","desk-heading"),node("p","Loading print settings…"));
    try {
      const data = await desk.api("print-edition");
      if (current !== generation || !adminToken) return;
      render(data);
    } catch (e) {
      if (current !== generation || !adminToken) return;
      panel.replaceChildren(node("h2","Print edition","desk-heading"),node("p",e.message),button("Retry",open));
    }
  }
  function render(data) {
    const heading = node("h2","Print edition","desk-heading");
    const desc = node("p","Issue 01 · The First Gaze · 48 pages · Peecho publication 2549464","desk-note");
    const card = node("div",null,"desk-card");
    card.append(node("h3", "Storefront"));
    const status = node("p",data.enabled ? "Print storefront is live." : "Print storefront is hidden.","desk-note");
    const controls = node("div",null,"print-controls");
    const toggle = button(data.enabled ? "Hide storefront" : "Publish storefront",async () => {
      if (!data.enabled && !confirm("Confirm the €20 Peecho listing and physical proof are ready before showing the public order link.")) return;
      toggle.disabled = true;
      try { await desk.api("print-edition","PATCH",{enabled:!data.enabled}); await publicLoad(); await open(); }
      catch(e) { status.textContent=e.message; toggle.disabled=false; }
    });
    controls.append(toggle,link("Peecho publication",dashboard),link("Test checkout",checkout),link("Read full digital edition","/assets/print-preview.html"),button("Discounts",()=>showDesk("discounts")));
    card.append(status,controls,node("p","Price, shipping, refunds and production are managed in Peecho. Hiding print ordering keeps the free digital reader available and does not disable separately shared checkout links.","desk-note"));
    const analytics = node("div",null,"desk-card");
    analytics.append(node("h3","Reader activity · last 30 days"));
    const stats=node("div",null,"print-admin-stats");
    for (const [label,event] of [["Checkout clicks","print_click"],["Digital reader clicks","print_preview"]]) {
      const stat=node("div",label);
      stat.append(node("strong",String(data.metrics.find(m=>m.event===event)?.total ?? 0)));
      stats.append(stat);
    }
    analytics.append(stats,node("p","Consent-based website clicks only; not purchases or unique visitors.","desk-note"));
    const orders=node("div",null,"desk-card");
    orders.append(node("h3","Verified Peecho orders"),node("p",data.apiConfigured ? "Merchant API configured." : "Merchant API not configured. Set PEECHO_MERCHANT_API_KEY on Render.","desk-note"),node("p",data.webhookConfigured ? "Webhook credentials configured; delivery must be tested in Peecho." : "Webhook not configured. Set PEECHO_SECRET_KEY and register the callback in Peecho.","desk-note"));
    const lookup=node("form",null,"print-controls");
    const input=node("input");
    input.placeholder="Peecho order ID"; input.setAttribute("aria-label","Peecho order ID"); input.inputMode="numeric"; input.pattern="[0-9]{1,18}"; input.maxLength=18; input.required=true;
    const submit=node("button","Sync order","btn btn-gold"); submit.type="submit"; submit.disabled=!data.apiConfigured;
    const message=node("p",null,"desk-note"); message.setAttribute("role","status");
    lookup.append(input,submit);
    lookup.onsubmit=async e=>{
      e.preventDefault(); submit.disabled=true; message.textContent="Verifying order…";
      try { await desk.api("print-edition/refresh","POST",{id:input.value.trim()}); await open(); }
      catch(e) {message.textContent=e.message;submit.disabled=false;}
    };
    orders.append(lookup,message);
    const counts=node("div",null,"print-admin-stats");
    for (const row of data.totals) {
      const cell=node("div",row.status); cell.append(node("strong",String(row.orders)),node("small",row.copies+" copies")); counts.append(cell);
    }
    if(data.totals.length) orders.append(counts);
    else orders.append(node("p","No verified orders synced yet. This is not an account-wide sales total.","desk-note"));
    if(data.orders.length) {
      const wrapper=node("div",null,"print-order-list"), table=node("table"), head=node("thead"), hr=node("tr");
      for(const title of ["Order","Status","Copies","Last synced"]) hr.append(node("th",title));
      head.append(hr); table.append(head); const body=node("tbody");
      for(const item of data.orders) {
        const tr=node("tr"); for(const value of [item.id,item.status,item.copies,new Date(item.updated).toLocaleString()]) tr.append(node("td",String(value))); body.append(tr);
      }
      table.append(body); wrapper.append(table); orders.append(wrapper);
    }
    orders.append(node("p","Only orders verified for this publication are retained. Sync historical orders by ID. Revenue and payout reports remain in Peecho.","desk-note"));
    const packs=node("div",null,"desk-card");
    packs.append(node("h3","Contributor release desk"),node("p","Private HD tearsheets and publication certificates are prepared. Files are held in the editor’s private Library, not on the public website. Record dispatch only after you personally send a pack.","desk-note"));
    if(!Array.isArray(data.contributors)){packs.append(node("p","Contributor records are not available yet. Refresh after the API deploys.","desk-note"));}
    else {
      packs.append(node("p",data.contributors.filter(p=>p.status==="sent").length+" of "+data.contributors.length+" packs marked sent","desk-note"));
      for(const p of data.contributors) {
        const item=node("section",null,"desk-card");
        item.append(node("h4",p.name+" · "+p.id),node("p",p.series+" — "+p.role),node("p","Pages "+p.pages.join(", ")+" · Credits "+p.creditPage+" · Prepared "+p.preparedAt,"desk-note"),node("p",p.pack,"desk-note"),node("p",p.status==="sent"?"Delivery recorded":"Prepared — not sent","desk-note"));
        const mark=button(p.status==="sent"?"Reopen delivery":"Record as sent",async()=>{
          const status=p.status==="sent"?"prepared":"sent";
          if(!confirm(status==="sent"?"Confirm you have actually sent this contributor’s files. This does not send an email.":"Return this pack to prepared status?"))return;
          const note=prompt("Optional delivery note (no private contact details):","");
          if(note===null)return;
          mark.disabled=true;
          try {await desk.api("print-edition/contributors/"+encodeURIComponent(p.id),"POST",{status,note:note.slice(0,300)});await open();}
          catch(e){mark.disabled=false;item.append(node("p",e.message,"desk-note"));}
        });
        item.append(mark);
        const history=node("details");history.append(node("summary","Delivery history"),node("p","Prepared · "+p.preparedAt,"desk-note"));
        for(const event of p.history||[]) history.append(node("p",new Date(event.createdAt).toLocaleString()+" · "+event.status+(event.note?" · "+event.note:""),"desk-note"));
        item.append(history);packs.append(item);
      }
    }
    panel.replaceChildren(heading,desc,card,analytics,orders,packs,button("Refresh",open));
  }
  window.printEdition={open,publicLoad,clear(){generation++; panel.replaceChildren();}};
  publicLoad();
})();
