// Zoho Mail HTTP API. Secrets are injected by Render, never returned to a client.
const regions = {
  us: ["https://accounts.zoho.com", "https://mail.zoho.com"],
  eu: ["https://accounts.zoho.eu", "https://mail.zoho.eu"],
  in: ["https://accounts.zoho.in", "https://mail.zoho.in"],
  au: ["https://accounts.zoho.com.au", "https://mail.zoho.com.au"],
  jp: ["https://accounts.zoho.jp", "https://mail.zoho.jp"],
  ca: ["https://accounts.zohocloud.ca", "https://mail.zohocloud.ca"],
  sa: ["https://accounts.zoho.sa", "https://mail.zoho.sa"],
} as const;
export function validEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 &&
    /^[^\s@,;<>\r\n]+@[^\s@,;<>\r\n]+\.[^\s@,;<>\r\n]+$/u.test(value);
}
function configuration() {
  const {ZOHO_CLIENT_ID: clientId, ZOHO_CLIENT_SECRET: clientSecret,
    ZOHO_REFRESH_TOKEN: refreshToken, ZOHO_MAIL_ACCOUNT_ID: accountId,
    ZOHO_MAIL_FROM: from, ZOHO_MAIL_REGION: region = "us"} = process.env;
  const endpoints = regions[region as keyof typeof regions];
  if (!endpoints || !clientId || !clientSecret || !refreshToken ||
    !accountId || !/^\d+$/.test(accountId) || !validEmail(from)) return null;
  return {clientId, clientSecret, refreshToken, accountId, from, endpoints};
}
export function mailReady() { return Boolean(configuration()); }
export function mailSender() { return configuration()?.from ?? null; }
export function testRecipient() {
  const address=process.env.CONTRIBUTOR_TEST_EMAIL;
  return validEmail(address)?address:null;
}
// Real delivery explicitly remains locked until the editor enables it after testing.
export function liveDeliveryReady(){return mailReady() && process.env.CONTRIBUTOR_DELIVERY_ENABLED==="true";}

export function validMessage(v: any) {
  return validEmail(v?.to) && typeof v?.subject === "string" && v.subject.trim().length > 0 &&
    v.subject.length <= 180 && !/[\r\n]/.test(v.subject) &&
    typeof v?.message === "string" && v.message.trim().length > 0 && v.message.length <= 12000 &&
    typeof v?.requestId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v?.requestId ?? "") &&
    v?.confirmed === true;
}
let cachedToken: { token: string; until: number } | undefined;
async function accessToken(config: NonNullable<ReturnType<typeof configuration>>) {
  if (cachedToken && cachedToken.until > Date.now()) return cachedToken.token;
  const response = await fetch(config.endpoints[0] + "/oauth/v2/token", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({grant_type:"refresh_token", client_id:config.clientId,
      client_secret:config.clientSecret, refresh_token:config.refreshToken}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || typeof data?.access_token !== "string") throw Error("Zoho authorization unavailable");
  cachedToken = {token:data.access_token, until:Date.now()+Math.max(0,Math.min(3600,Number(data.expires_in)||3600)-120)*1000};
  return cachedToken.token;
}
export async function sendContributorEmail(to: string, subject: string, message: string, url: string | null):
 Promise<{state:"accepted"|"failed"|"unknown"; providerId?:string}> {
  const config = configuration();
  if (!config) return {state:"failed"};
  let token: string;
  try { token = await accessToken(config); } catch { return {state:"failed"}; }
  try {
    const response = await fetch(config.endpoints[1]+"/api/accounts/"+config.accountId+"/messages", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(18000),
      headers:{"Authorization":"Zoho-oauthtoken "+token,"Content-Type":"application/json","Accept":"application/json"},
      body:JSON.stringify({fromAddress:config.from,toAddress:to,subject,
        content:message+(url?"\n\nYour private publication pack (HD tearsheets, certificate and credits):\n"+url+
        "\n\nThis link expires in seven days. Please keep it private.":"\n\nTEST ONLY — no contributor files or records were accessed.")+"\nRÉVÈLE — revelemagazine.com",
        mailFormat:"plaintext",encoding:"UTF-8",askReceipt:"no"}),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && Number(data?.status?.code) >= 200 && Number(data?.status?.code) < 300) {
      const msg = data?.data?.messageId;
      return {state:"accepted",providerId:typeof msg==="string"||typeof msg==="number"?String(msg).slice(0,128):undefined};
    }
    if (response.status===401) cachedToken=undefined;
    // An uncertain result must never automatically send twice.
    return {state:response.status>=400 && response.status<500 ? "failed":"unknown"};
  } catch {return {state:"unknown"};}
}
