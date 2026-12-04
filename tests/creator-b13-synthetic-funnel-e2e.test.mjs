/**
 * B13 purely synthetic, in-memory contract integration test.
 * All Supabase and Resend requests are intercepted. No credentials, real
 * recipient, database mutations, provider emails, or public pages are used.
 * This verifies backend handoffs, NOT a publicly usable registration flow.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {onRequestPost as privateIntake} from "../functions/api/creator-private-lead-intake.ts";
import {dispatchOneResendOutbox} from "../functions/_lib/creator-resend-outbox-dispatch.ts";
import {confirmPendingCreatorLead} from "../functions/_lib/creator-lead-workflow.ts";
import {openOutboxMail} from "../functions/_lib/creator-mail-outbox.ts";
import {sha256Token} from "../functions/_lib/creator-email-verification.ts";
import {renderVerifiedLeadMagnet} from "../functions/_lib/creator-resource-delivery.ts";

const creatorId="11111111-1111-4111-8111-111111111111";
const magnetId="22222222-2222-4222-8222-222222222222";
const outboxId="33333333-3333-4333-8333-333333333333";
const leaseId="44444444-4444-4444-8444-444444444444";
const privateKey="test-private-operator-key-"+("Z".repeat(40));
const dbSecret="test-server-only-credential-"+("Q".repeat(40));
const resendKey="re_"+("R".repeat(40));
const key=Uint8Array.from({length:32},(_,i)=>i+1);
const url="https://sample.supabase.co";
const env={
 RMP_CREATOR_PRIVATE_TRIAL:"true",RMP_CREATOR_PRIVATE_KEY:privateKey,
 RMP_CREATOR_INTAKE_ENABLED:"true",RMP_CREATOR_CONFIRMATION_ENABLED:"true",
 RMP_CONFIRMATION_DISPATCH_ENABLED:"true",RMP_RESEND_DOMAIN_VERIFIED:"true",
 RMP_SUPABASE_URL:url,RMP_SUPABASE_SERVICE_KEY:dbSecret,
 RMP_OUTBOX_KEY_B64URL:Buffer.from(key).toString("base64url"),
 RMP_OUTBOX_KEY_ID:"mail-v1",RESEND_API_KEY:resendKey
};
const lead={
 creator_id:creatorId,magnet_id:magnetId,email:"reader@example.com",
 full_name:"Test Reader",privacy_version:"v1",
 delivery_consent_text:"I request this free resource by email",
 marketing_opt_in:false
};
const resource={
 creatorId,magnetId,creatorName:"Synthetic Creator",format:"checklist",
 title:"Checklist sintetica",subtitle:"Solo per il collaudo",
 content:"Un contenuto di prova sufficientemente lungo per verificare la consegna locale. Nessuna risorsa reale viene pubblicata.",
 status:"approved"
};
function intakeContext(body=lead, keyHeader=privateKey){
 return {env,request:new Request("https://rmpworks.com/api/creator-private-lead-intake",{
  method:"POST",headers:{"origin":"https://rmpworks.com","x-rmp-private-key":keyHeader,
   "content-type":"application/json"},body:JSON.stringify(body)
 })};
}
function allowedResource(verified=false,grant=false){
 return {releaseEnabled:true,creatorPublished:true,emailVerified:verified,
  downloadGrantValid:grant,tenantId:creatorId,magnetId};
}

test("synthetic private funnel: intake -> encrypted outbox -> fake Resend -> one-time confirmation -> gated resource",async()=>{
 const originalFetch=globalThis.fetch;
 const requests=[];
 const state={stored:false,verified:false,claimed:false,acknowledged:false,
  envelope:null,digest:null,eventId:null,providerEmail:null};
 const fakeFetch=async(input,init={})=>{
  const target=String(input),path=new URL(target).pathname;
  requests.push(path);
  if(path==="/rest/v1/creator_site_snapshots")
   return Response.json([{display_name:"Synthetic Creator",published:true,published_at:"2026-12-01T10:00:00Z"}]);
  if(path==="/rest/v1/creator_lead_magnets")
   return Response.json([{id:magnetId}]);
  if(path==="/rest/v1/rpc/creator_create_lead_with_outbox"){
   assert.equal(state.stored,false);
   const p=JSON.parse(init.body);
   assert.equal(p.p_creator_id,creatorId);
   assert.equal(p.p_magnet_id,magnetId);
   assert.equal(p.p_marketing_opt_in,false);
   assert.match(p.p_digest,/^[a-f0-9]{64}$/);
   assert.match(p.p_event_id,/^[a-f0-9]{64}$/);
   assert.ok(!JSON.stringify(p).includes("confirm-email?token="));
   state.stored=true;
   state.digest=p.p_digest;
   state.eventId=p.p_event_id;
   state.envelope={version:1,keyId:p.p_key_id,iv:p.p_iv,ciphertext:p.p_ciphertext};
   return Response.json(true);
  }
  if(path==="/rest/v1/rpc/creator_claim_confirmation_mail"){
   if(!state.stored||state.claimed)return Response.json([]);
   state.claimed=true;
   return Response.json([{outbox_id:outboxId,event_id:state.eventId,
    ciphertext:state.envelope.ciphertext,iv:state.envelope.iv,
    key_id:state.envelope.keyId,envelope_version:1,provider_idempotent:true,
    lease_token:leaseId,attempts:1,
    expires_at:new Date(Date.now()+15*60*1000).toISOString()}]);
  }
  if(path==="/rest/v1/rpc/creator_can_dispatch_confirmation_mail"){
   assert.equal(state.stored,true);
   return Response.json(true);
  }
  if(target==="https://api.resend.com/emails"){
   assert.equal(init.headers["idempotency-key"],"creator-confirmation/"+state.eventId);
   assert.equal(init.headers.authorization,"Bearer "+resendKey);
   state.providerEmail=JSON.parse(init.body);
   return Response.json({id:"synthetic-msg-1234567"});
  }
  if(path==="/rest/v1/rpc/creator_ack_confirmation_mail"){
   assert.equal(JSON.parse(init.body).p_outcome,"accepted");
   state.acknowledged=true;
   return Response.json(true);
  }
  if(path==="/rest/v1/rpc/creator_consume_email_token"){
   const digest=JSON.parse(init.body).p_digest;
   if(digest===state.digest&&!state.verified){
    state.verified=true;
    return Response.json(true);
   }
   return Response.json(false);
  }
  throw Error("Unexpected network destination in synthetic test");
 };
 try{
  // private HTTP handler makes two publication checks before the atomic RPC
  globalThis.fetch=fakeFetch;
  const response=await privateIntake(intakeContext());
  assert.equal(response.status,202);
  assert.deepEqual(await response.json(),{ok:true});
  assert.equal(state.stored,true);
  assert.equal(state.providerEmail,null);
  assert.equal(renderVerifiedLeadMagnet(allowedResource(false,false),resource).status,404);

  // The confirmation URL exists only inside the encrypted outbox until dispatch.
  const sealed=await openOutboxMail(state.envelope,{key,keyId:"mail-v1",associatedId:state.eventId});
  assert.equal(sealed.recipient,"reader@example.com");
  assert.match(sealed.confirmationUrl,/^https:\/\/rmpworks\.com\/creator\/confirm-email\?token=/);

  const delivery=await dispatchOneResendOutbox({
   ...env,RMP_CREATOR_PUBLIC_RELEASE:"true"
  },{fetcher:fakeFetch});
  assert.equal(delivery,"sent");
  assert.equal(state.acknowledged,true);
  assert.deepEqual(state.providerEmail.to,["reader@example.com"]);
  assert.ok(state.providerEmail.text.includes(sealed.confirmationUrl));

  // Simulate what the visitor would do with the emailed single-use token.
  const token=new URL(sealed.confirmationUrl).searchParams.get("token");
  assert.equal(await sha256Token(token),state.digest);
  const settings={publicReleaseEnabled:true,confirmationEnabled:true,
   db:{authorizedByServer:true,supabaseUrl:url,backendSecret:dbSecret},
   fetcher:fakeFetch};
  assert.equal(await confirmPendingCreatorLead(settings,token),"verified");
  assert.equal(await confirmPendingCreatorLead(settings,token),"invalid");

  // Verified email is necessary but NOT sufficient. Real grant issuance
  // and a browser-facing redeem/download route remain unimplemented.
  assert.equal(renderVerifiedLeadMagnet(allowedResource(true,false),resource).status,404);
  const permitted=renderVerifiedLeadMagnet(allowedResource(true,true),resource);
  assert.equal(permitted.status,200);
  assert.match(await permitted.text(),/Checklist sintetica/);
  assert.match(permitted.headers.get("cache-control"),/no-store/);
  assert.equal(renderVerifiedLeadMagnet({
   ...allowedResource(true,true),tenantId:outboxId
  },resource).status,404);
  assert.equal(requests.filter(p=>p==="/rest/v1/rpc/creator_create_lead_with_outbox").length,1);
  assert.equal(requests.filter(p=>p==="/emails").length,1);
  assert.equal(requests.filter(p=>p==="/rest/v1/rpc/creator_consume_email_token").length,2);
 }finally{
  globalThis.fetch=originalFetch;
 }
});

test("operator key mismatch rejects intake before any synthetic remote call",async()=>{
 const originalFetch=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async()=>{calls++;throw Error("Unexpected remote call")};
 try{
  const response=await privateIntake(intakeContext(lead,"X".repeat(48)));
  assert.equal(response.status,404);
  assert.equal(calls,0);
 }finally{globalThis.fetch=originalFetch;}
});
