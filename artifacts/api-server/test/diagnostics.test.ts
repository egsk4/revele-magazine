import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdmission, diagnostics, errorBody, recordRequest, errorCode, routeGroup } from "../src/lib/diagnostics.ts";

test("admission rejects overload and releases slots exactly once",()=>{
  const limit=createAdmission(3);
  const one=limit.acquire()!,two=limit.acquire()!,three=limit.acquire()!;
  assert.equal(limit.active,3);
  assert.equal(limit.acquire(),null);
  one();one();assert.equal(limit.active,2);assert.ok(limit.acquire());
  two();three();
});
test("request logs never retain raw paths, email addresses or query values",()=>{
  assert.equal(routeGroup("/api/track/private@example.com?secret=123"),"/api/track");
  assert.equal(routeGroup("/secret/private@example.com"),"[unmatched]");
  for(let i=0;i<120;i++)recordRequest({reference:"safe-"+i,url:"/api/members/private@example.com?token=secret",method:"POST",status:503,ms:100,code:"SERVICE_UNAVAILABLE"});
  const data=diagnostics();
  assert.equal(data.serverErrors,120);
  assert.equal(data.recent.length,40);
  assert.doesNotMatch(JSON.stringify(data),/private@example.com|token=secret/);
});
test("stable error codes and references preserve public error wording",()=>{
  assert.equal(errorCode(429),"RATE_LIMITED");
  assert.deepEqual(errorBody({error:"Try again",code:"SUBMISSION_BUSY"},503,"ref-1"),{error:"Try again",code:"SUBMISSION_BUSY",requestId:"ref-1"});
});
