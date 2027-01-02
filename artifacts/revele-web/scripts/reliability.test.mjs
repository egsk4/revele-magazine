import {test} from "node:test";
import assert from "node:assert/strict";
import {readPublication} from "../seo-config.js";
import middleware from "../middleware.js";
import {readFileSync} from "node:fs";
import vm from "node:vm";
test("50 concurrent publication reads share one upstream call; next read refreshes",async(t)=>{
  let hits=0;
  t.mock.method(globalThis,"fetch",async()=>{hits++;await new Promise(r=>setTimeout(r,5));return Response.json({hiddenPages:["mood"]})});
  const data=await Promise.all(Array.from({length:50},()=>readPublication()));
  assert.equal(hits,1);assert.equal(data.length,50);assert.deepEqual(data[0].hiddenPages,["mood"]);
  await readPublication();assert.equal(hits,2);
});
test("upstream failure is not cached",async(t)=>{
  let calls=0;t.mock.method(globalThis,"fetch",async()=>{if(++calls===1)throw Error("offline");return Response.json({hiddenPages:[]})});
  assert.equal(await readPublication(),null);assert.deepEqual((await readPublication()).hiddenPages,[]);
});
test("unknown public page has real 404 and unique reference; no raw user path or query",async()=>{
  const r=await middleware(new Request("https://example.org/private-email@example.com?token=secret"));
  assert.equal(r.status,404);assert.match(r.headers.get("X-Request-ID"),/^[a-f0-9-]{36}$/);
  const html=await r.text();assert.match(html,/PAGE_NOT_FOUND/);assert.doesNotMatch(html,/private-email|token=secret/);
  assert.match(html,new RegExp(r.headers.get("X-Request-ID")));
});
test("missing feature and unavailable upstream are distinct",async(t)=>{
  let available=true;t.mock.method(globalThis,"fetch",async(url)=>{
    const path=new URL(url).pathname;
    if(path.endsWith("settings"))return Response.json({hiddenPages:[]});
    if(path.endsWith("featured"))return available?Response.json({featured:[]}):new Response("",{status:503});
    return new Response("<html><head></head></html>");
  });
  const request=()=>middleware(new Request("https://example.org/featured/missing"));
  let r=await request();assert.equal(r.status,404);assert.match(await r.text(),/FEATURE_NOT_FOUND/);
  available=false;r=await request();assert.equal(r.status,503);assert.match(await r.text(),/FEATURE_TEMPORARILY_UNAVAILABLE/);
  assert.equal(r.headers.get("Retry-After"),"15");
});
test("temporary uploads retry only transient errors and never retry permanent validation",async()=>{
  const js=readFileSync(new URL("../public/assets/revele.js",import.meta.url),"utf8");
  const fn=js.slice(js.indexOf("async function uploadWithRetry"),js.indexOf("async function submitForm"));
  let hits=0;let failStatus=503;
  const ctx={Math,TypeError,setTimeout:fn=>fn(),uploadFileToR2:async()=>{hits++;if(hits<3)throw Object.assign(Error("Failed"),{status:failStatus});return "key"}};
  vm.runInNewContext(fn,ctx);
  assert.equal(await ctx.uploadWithRetry({},()=>true),"key");assert.equal(hits,3);
  hits=0;failStatus=400;await assert.rejects(ctx.uploadWithRetry({},()=>true));assert.equal(hits,1);
  hits=0;await assert.rejects(ctx.uploadWithRetry({},()=>false));assert.equal(hits,0);
});
