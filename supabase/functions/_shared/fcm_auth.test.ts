import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildAssertion, signAssertion } from "./fcm_auth.ts";
const sa={project_id:"test",client_email:"test@example.com",private_key:"",token_uri:"https://oauth2.googleapis.com/token"};
Deno.test("FCM assertion claims are RS256 and expire after one hour",()=>{
 assertEquals(buildAssertion(sa,1000),{header:{alg:"RS256",typ:"JWT"},claims:{iss:sa.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:sa.token_uri,iat:1000,exp:4600}});
});
Deno.test("FCM assertion signature verifies with the generated public key",async()=>{
 const keys=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const der=new Uint8Array(await crypto.subtle.exportKey("pkcs8",keys.privateKey));
 const pem=`-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----`;
 const jwt=await signAssertion({...sa,private_key:pem},1000), [h,c,s]=jwt.split(".");
 const sig=Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
 assertEquals(await crypto.subtle.verify("RSASSA-PKCS1-v1_5",keys.publicKey,sig,new TextEncoder().encode(`${h}.${c}`)),true);
});
Deno.test("push sender uses no Lovable transport or key",async()=>{
 const source=await Deno.readTextFile(new URL("../send-notification/index.ts",import.meta.url));
 assertEquals(source.includes("connector-gateway.lovable.dev"),false); assertEquals(source.includes("LOVABLE_API_KEY"),false);
});
