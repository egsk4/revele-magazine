// Bounded, process-local operational diagnostics. Never store request bodies,
// credentials, query strings, IPs, filenames, or user-supplied path fragments.
import { randomUUID } from "node:crypto";

export const requestId = () => randomUUID();
export function errorCode(status: number) {
  return ({400:"INVALID_REQUEST",401:"AUTH_REQUIRED",403:"ACCESS_DENIED",404:"NOT_FOUND",405:"METHOD_NOT_ALLOWED",408:"REQUEST_TIMEOUT",409:"CONFLICT",413:"PAYLOAD_TOO_LARGE",415:"UNSUPPORTED_MEDIA",422:"VALIDATION_FAILED",429:"RATE_LIMITED",500:"SERVER_ERROR",502:"UPSTREAM_ERROR",503:"SERVICE_UNAVAILABLE",504:"UPSTREAM_TIMEOUT"} as Record<number,string>)[status] || "REQUEST_FAILED";
}
const routes = new Set(["healthz","settings","count","featured","site-images","home-picks","print-edition","newsletter","metrics","submit","upload-url","track","members","admin"]);
export function routeGroup(url: string) {
  const parts=url.split("?")[0].toLowerCase().split("/");
  return parts[1]==="api" && routes.has(parts[2]) ? "/api/"+parts[2] : "[unmatched]";
}
export function errorBody(body: unknown,status: number,id: string) {
  const value: Record<string,unknown>=body && typeof body==="object" && !Array.isArray(body) ? body as Record<string,unknown> : {error:"Request failed."};
  const code=typeof value.code==="string" && /^[A-Z_0-9]{1,64}$/.test(value.code) ? value.code : errorCode(status);
  return {...value,code,requestId:id};
}
type Event={at:string;reference:string;route:string;method:string;status:number;ms:number;code:string};
const recent:Event[]=[];
const startedAt=new Date().toISOString();
let calls=0, failures=0, errors=0, slow=0;
export function recordRequest(input: {reference:string;url:string;method:string;status:number;ms:number;code?:string}) {
  calls++;
  if(input.status>=400)failures++;
  if(input.status>=500)errors++;
  if(input.ms>=2000)slow++;
  if(input.status>=400 || input.ms>=2000) {
    recent.push({at:new Date().toISOString(),reference:input.reference,route:routeGroup(input.url),method:["GET","HEAD","POST","PUT","PATCH","DELETE","OPTIONS"].includes(input.method)?input.method:"OTHER",status:input.status,ms:Math.max(0,Math.round(input.ms)),code:input.code||(input.status>=400?errorCode(input.status):"SLOW_REQUEST")});
    if(recent.length>100)recent.shift();
  }
}
export function diagnostics() {
  return {startedAt,requests:calls,failedRequests:failures,serverErrors:errors,slowRequests:slow,recent:recent.slice(-40).reverse()};
}
export function createAdmission(limit:number) {
  let active=0;
  return {
    get active(){return active;},
    acquire(){
      if(active>=limit)return null;
      active++;
      let released=false;
      return ()=>{if(!released){released=true;active--;}};
    }
  };
}
