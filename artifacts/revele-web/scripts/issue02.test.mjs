import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { callClosed } from "../seo-config.js";
const source=readFileSync(new URL("../public/assets/second-skin.js",import.meta.url),"utf8");
function fixture(){
  const state=[{textContent:""}],note=[{textContent:""}],link=[{hidden:true}];
  const window={};
  vm.runInNewContext(source,{window,document:{querySelectorAll:k=>k==="[data-issue02-state]"?state:k==="[data-issue02-note]"?note:link}});
  return {api:window.issueDesk,state,note,link};
}
test("legacy and current issue labels scope separately",()=>{
  const {api}=fixture();
  assert.equal(api.issueKey("Issue 01 — The First Gaze"),"01");
  assert.equal(api.issueKey("Issue 02 — Second Skin"),"02");
  assert.equal(api.issueKey("Issue 020"),"other");
  assert.equal(api.issueKey(null),"other");
  assert.equal(api.issueKey("Issue 10"),"other");
});
test("counts only supplied issue rows; never re-labels submissions",()=>{
  const {api}=fixture(); const rows=[{issue:"Issue 01",status:"accepted"},{issue:"Issue 02",status:"reviewing"},{issue:"Issue 02",status:"published"}];
  const counts=api.counts(rows.filter(r=>api.issueKey(r.issue)==="02"));
  assert.equal(counts.total,2);assert.equal(counts.accepted,0);assert.equal(counts.reviewing,1);assert.equal(counts.published,1);
  assert.equal(rows[0].issue,"Issue 01");
});
test("teaser does not invite submissions until Issue 02 is active",()=>{
  const {api,state,link}=fixture();
  api.syncPublic("open",{issue:"Issue 01"});
  assert.equal(link[0].hidden,true);assert.match(state[0].textContent,/development/);
  api.syncPublic("closed",{issue:"Issue 02"});
  assert.equal(link[0].hidden,true);assert.match(state[0].textContent,/closed/);
  api.syncPublic("open",{issue:"Issue 02"});
  assert.equal(link[0].hidden,false);assert.match(state[0].textContent,/open/);
});
test("SEO only indexes open submission page for active Issue 02",()=>{
  assert.equal(callClosed({hiddenPages:[],site:{issue:"Issue 01"},deadline:null}),true);
  assert.equal(callClosed({hiddenPages:["submit"],site:{issue:"Issue 02"},deadline:null}),true);
  assert.equal(callClosed({hiddenPages:[],site:{issue:"Issue 02"},deadline:"2099-01-01"}),false);
});
test("the published reader and checkout remain in the archive",()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.equal((html.match(/https:\/\/www\.peecho\.com\/print\/en\/2549464/g)||[]).length,2);
  assert.equal((html.match(/href="\/assets\/print-preview.html"/g)||[]).length,2);
  assert.match(html, /id="print-edition" class="print-edition" data-fixed-issue/);
  assert.match(html,/id="inbox-issue"/);
  assert.match(html,/id="issues-admin"/);
});

test("synthetic CMS copy entries without a parent do not interrupt publication startup",()=>{
  const js=readFileSync(new URL("../public/assets/publication.js",import.meta.url),"utf8");
  const functionSource=js.slice(js.indexOf("  function words(t)"),js.indexOf("  function restoreLabel"));
  const ctx={current:{issue:"Issue 02",title:"Second Skin"}};
  vm.runInNewContext(functionSource,ctx);
  assert.equal(ctx.words({key:"home-closed",original:"Submissions closed"}),"Submissions closed");
  assert.equal(ctx.words({key:"archive",original:"Issue 01 — The First Gaze",parent:{closest:()=>true}}),"Issue 01 — The First Gaze");
});

test("the new teaser follows the selected theme and contains only the essential announcement",()=>{
  const css=readFileSync(new URL("../public/assets/second-skin.css",import.meta.url),"utf8");
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(css,/\.secondskin-hero,\.secondskin-brief\s*\{\s*color:var\(--text\); background:var\(--bg\)/);
  assert.doesNotMatch(css,/background:\s*#(?:fff|f5f5f7)\b/i);
  const hero=html.slice(html.indexOf('class="secondskin-hero"'),html.indexOf('class="cover legacy-issue"'));
  assert.match(hero,/Second <i>Skin<\/i>/);
  assert.equal((hero.match(/<p\b/g)||[]).length,2);
  assert.doesNotMatch(hero,/secondskin-fold|secondskin-edition|secondskin-baseline/);
});
