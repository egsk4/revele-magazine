"use strict";
(() => {
  const panel = document.getElementById("discount-admin");
  const coupons = "https://www.peecho.com/dashboard/coupons";
  const credit = "https://www.peecho.com/dashboard/coupons/balance?merchantId=68673";
  const node = (tag, content, cls) => {
    const e = document.createElement(tag);
    if (content != null) e.textContent = content;
    if (cls) e.className = cls;
    return e;
  };
  const link = (text, href, cls = "btn btn-ghost") => {
    const a = node("a", text, cls);
    a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; return a;
  };
  const button = (text, click) => {
    const b = node("button", text, "btn btn-ghost");
    b.type = "button"; b.onclick = click; return b;
  };
  const field = (label, el) => { const l = node("label",label); l.append(el); return l; };
  const input = (type, value, options = {}) => {
    const e = node("input"); e.type = type; e.value = value;
    Object.assign(e, options); return e;
  };
  const euros = new Intl.NumberFormat("en-IE",{style:"currency",currency:"EUR"});
  let mounted = false;
  function open() {
    if (!adminToken || mounted) return;
    mounted = true;
    const heading = node("h2","Discounts","desk-heading");
    const desc = node("p","Issue 01 · The First Gaze · Coupon planning and management","desk-note");
    const account = node("div",null,"desk-card");
    account.append(node("h3","Peecho coupons"),node("p","Create, activate and manage redeemable codes in your Peecho merchant dashboard. Peecho requires at least €10 in prepaid credit before creating coupons.","desk-note"));
    const management = node("div",null,"discount-actions");
    management.append(link("Manage coupons",coupons,"btn btn-gold"),link("Check or top up credit",credit),link("Test checkout","https://www.peecho.com/print/en/2549464"));
    account.append(management,node("p","Coupon availability, exact credit balance and redemptions are managed by Peecho. This panel does not create active coupons or read your credit balance.","desk-note"));
    const planner = node("div",null,"desk-card");
    planner.append(node("h3","Plan a campaign"),node("p","Estimate how a discount affects your margin before creating it in Peecho. All figures are editable estimates in EUR.","desk-note"));
    const code = input("text","FIRSTGAZE10",{maxLength:48,spellcheck:false,autocomplete:"off"});
    const type = node("select");
    for (const [v,label] of [["percent","Percentage"],["fixed","Fixed amount (EUR)"]]) {
      const option = node("option",label); option.value = v; type.append(option);
    }
    type.value = "percent";
    const amount = input("number","10",{min:"0",max:"100",step:"0.01"});
    const price = input("number","20",{min:"0.01",max:"10000",step:"0.01"});
    const cost = input("number","11.16",{min:"0",max:"10000",step:"0.01"});
    const quantity = input("number","5",{min:"1",max:"10000",step:"1"});
    const fields = node("div",null,"discount-grid");
    fields.append(field("Proposed code",code),field("Discount type",type),field("Discount value",amount),field("Retail price (€)",price),field("Wholesale per copy (€)",cost),field("Expected redemptions",quantity));
    const metrics = node("div",null,"discount-metrics");
    const outputs = [];
    for (const label of ["Price after discount","Margin per copy","Discount budget","Estimated total margin"]) {
      const cell = node("div",label), value = node("strong","—");
      cell.append(value); metrics.append(cell); outputs.push(value);
    }
    const note = node("p",null,"desk-note"); note.setAttribute("role","status");
    const controls = node("div",null,"discount-actions");
    const copy = button("Copy campaign details",async()=>{
      const data = calculate();
      if (!data) return;
      const text = [`Draft coupon: ${code.value.trim()}`,`Discount: ${type.value === "percent" ? amount.value+"%" : euros.format(Number(amount.value))}`,`Retail: ${euros.format(data.net)}`,`Estimated margin per copy: ${euros.format(data.margin)}`,`Expected redemptions: ${data.qty}`,`Estimated discount budget: ${euros.format(data.budget)}`,"Not active. Create in Peecho."].join("\n");
      try { await navigator.clipboard.writeText(text); note.textContent="Campaign details copied. Create the actual coupon in Peecho."; }
      catch { note.textContent="Clipboard unavailable; copy the code and values manually."; }
    });
    controls.append(copy,link("Create in Peecho",coupons,"btn btn-gold"));
    function calculate() {
      const p = price.valueAsNumber, c = cost.valueAsNumber, a = amount.valueAsNumber, qty = quantity.valueAsNumber;
      if (![p,c,a,qty].every(Number.isFinite) || p < 0.01 || p > 10000 || c < 0 || c > 10000 || a < 0 || !Number.isInteger(qty) || qty < 1 || qty > 10000 || (type.value === "percent" ? a > 100 : a > p)) return null;
      const cents = Math.round(p*100), wholesale = Math.round(c*100);
      const discount = type.value === "percent" ? Math.round(cents*a/100) : Math.round(a*100);
      const net = (cents-discount)/100, margin = (cents-discount-wholesale)/100;
      return {net,margin,budget:discount*qty/100,total:(cents-discount-wholesale)*qty/100,qty};
    }
    function update() {
      amount.max = type.value === "percent" ? "100" : price.value;
      const data=calculate();
      if (!data) { outputs.forEach(o=>o.textContent="—"); note.textContent="Enter valid positive prices, discount and whole-number redemptions. A fixed discount cannot exceed the retail price.";copy.disabled=true;return; }
      [data.net,data.margin,data.budget,data.total].forEach((n,i)=>{outputs[i].textContent=euros.format(n);outputs[i].classList.toggle("discount-loss",n<0);});
      copy.disabled=!/^[-A-Za-z0-9_]{1,48}$/.test(code.value.trim());
      note.textContent=data.margin<0 ? "Warning: this discount exceeds your gross margin. You would lose money per copy before other charges." : "Estimated product margin only; excludes shipping, taxes, fees and any other charges. Peecho determines actual credit requirements.";
    }
    for (const el of [code,type,amount,price,cost,quantity]) {el.addEventListener("input",update);el.addEventListener("change",update);}
    planner.append(fields,metrics,note,controls);
    panel.replaceChildren(heading,desc,account,planner);
    update();
  }
  window.discountAdmin = {open,clear(){mounted=false;panel.replaceChildren();}};
})();
