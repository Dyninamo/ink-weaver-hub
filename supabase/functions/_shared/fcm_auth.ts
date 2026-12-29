import type { ServiceAccount } from "./push_message.ts";
export function buildAssertion(sa: ServiceAccount, nowSec: number) {
  return { header: { alg: "RS256", typ: "JWT" }, claims: {
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: sa.token_uri, iat: nowSec, exp: nowSec + 3600,
  } };
}
const base64url = (bytes: Uint8Array) => { let s=""; for(const b of bytes) s+=String.fromCharCode(b); return btoa(s).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_"); };
export async function signAssertion(sa: ServiceAccount, nowSec: number): Promise<string> {
  const {header,claims}=buildAssertion(sa,nowSec), enc=new TextEncoder();
  const input=`${base64url(enc.encode(JSON.stringify(header)))}.${base64url(enc.encode(JSON.stringify(claims)))}`;
  const pem=sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
  const der=Uint8Array.from(atob(pem),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc.encode(input));
  return `${input}.${base64url(new Uint8Array(signature))}`;
}
export async function accessToken(sa: ServiceAccount): Promise<string> {
  // Only Google's OAuth token endpoints are accepted, even from configured credentials.
  if(!["https://oauth2.googleapis.com/token","https://accounts.google.com/o/oauth2/token"].includes(sa.token_uri)) throw new Error("invalid Google token endpoint");
  const assertion=await signAssertion(sa,Math.floor(Date.now()/1000));
  const response=await fetch(sa.token_uri,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(15000)});
  if(!response.ok) throw new Error(`Google token exchange failed [${response.status}]`);
  const body=await response.json(); if(typeof body.access_token!=="string" || !body.access_token) throw new Error("Google token response missing access token");
  return body.access_token;
}
