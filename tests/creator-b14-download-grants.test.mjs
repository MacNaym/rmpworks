import test from "node:test";
import assert from "node:assert/strict";
import {confirmEmailAndIssueDownload,redeemGrantedDownload} from "../functions/_lib/creator-download-grants.ts";
import {issueEmailVerification,sha256Token} from "../functions/_lib/creator-email-verification.ts";
const db={authorizedByServer:true,supabaseUrl:"https://sample.supabase.co",
 serviceKey:"fake-server-only-key-"+("Z".repeat(48))};
const creatorId="11111111-1111-4111-8111-111111111111";
const magnetId="22222222-2222-4222-8222-222222222222";
const approved={creator_account_id:creatorId,magnet_id:magnetId,
 creator_name:"Synthetic Creator",format:"checklist",title:"Checklist sintetica",
 subtitle:"Prova di consegna",
 content:"Un contenuto di prova sufficientemente lungo per verificare la consegna locale. Nessuna risorsa reale viene pubblicata."};
const never=async()=>{throw Error("unexpected remote call")};

test("grant issuance disabled by default, invalid tokens fail without network",async()=>{
 const token=(await issueEmailVerification()).token;
 assert.deepEqual(await confirmEmailAndIssueDownload(db,token,{fetcher:never}),{status:"disabled"});
 assert.deepEqual(await confirmEmailAndIssueDownload(db,"not-a-token",{enabled:true,fetcher:never}),{status:"invalid"});
 assert.deepEqual(await confirmEmailAndIssueDownload({...db,serviceKey:""},token,{enabled:true,fetcher:never}),{status:"unavailable"});
});

test("email confirmation RPC receives only digests, returns independent random grant",async()=>{
 const email=(await issueEmailVerification()).token;
 let calls=0;
 const fetcher=async(path,init)=>{
  calls++;
  assert.match(path,/\/rpc\/creator_verify_email_and_create_grant$/);
  assert.equal(init.method,"POST");
  assert.equal(init.headers.authorization,"Bearer "+db.serviceKey);
  const x=JSON.parse(init.body);
  assert.equal(x.p_email_digest,await sha256Token(email));
  assert.match(x.p_grant_digest,/^[a-f0-9]{64}$/);
  assert.notEqual(x.p_email_digest,x.p_grant_digest);
  assert.ok(!init.body.includes(email));
  return Response.json(true);
 };
 const outcome=await confirmEmailAndIssueDownload(db,email,{enabled:true,fetcher});
 assert.equal(outcome.status,"issued");
 assert.match(outcome.downloadToken,/^[A-Za-z0-9_-]{43}$/);
 assert.notEqual(outcome.downloadToken,email);
 assert.equal(calls,1);
});

test("expired/replayed email tokens and DB failures cannot issue grants",async()=>{
 const token=(await issueEmailVerification()).token;
 assert.deepEqual(await confirmEmailAndIssueDownload(db,token,{
  enabled:true,fetcher:async()=>Response.json(false)}),{status:"invalid"});
 assert.deepEqual(await confirmEmailAndIssueDownload(db,token,{
  enabled:true,fetcher:async()=>new Response(null,{status:503})}),{status:"unavailable"});
 assert.deepEqual(await confirmEmailAndIssueDownload(db,token,{
  enabled:true,fetcher:async()=>{throw Error("db offline")}}),{status:"unavailable"});
});

test("grant redeem endpoint is never called unless enabled with well-formed token",async()=>{
 const token=(await issueEmailVerification()).token;
 assert.equal((await redeemGrantedDownload(db,token,{fetcher:never})).status,404);
 assert.equal((await redeemGrantedDownload(db,"invalid",{enabled:true,fetcher:never})).status,404);
 assert.equal((await redeemGrantedDownload({...db,serviceKey:""},token,{enabled:true,fetcher:never})).status,404);
});

test("download grant RPC receives only digest and returns approved tenant-scoped attachment",async()=>{
 const token=(await issueEmailVerification()).token;
 let calls=0;
 const fetcher=async(path,init)=>{
  calls++;
  assert.match(path,/\/rpc\/creator_redeem_download_grant$/);
  assert.equal(init.method,"POST");
  assert.deepEqual(JSON.parse(init.body),{p_grant_digest:await sha256Token(token)});
  assert.equal(init.body.includes(token),false);
  return Response.json([approved]);
 };
 const response=await redeemGrantedDownload(db,token,{enabled:true,fetcher});
 assert.equal(response.status,200);
 assert.equal(calls,1);
 assert.match(response.headers.get("content-disposition"),/attachment/);
 assert.match(response.headers.get("cache-control"),/no-store/);
 assert.match(response.headers.get("content-security-policy"),/sandbox/);
 assert.match(await response.text(),/Checklist sintetica/);
});

test("replayed, cross-tenant malformed and removed magnet grants fail closed",async()=>{
 const token=(await issueEmailVerification()).token;
 for(const rows of [[],[approved,approved],
  [{...approved,creator_account_id:"not-an-id"}],
  [{...approved,magnet_id:"bogus"}],
  [{...approved,format:"exe"}],
  [{...approved,content:"short"}]]) {
  const response=await redeemGrantedDownload(db,token,{
   enabled:true,fetcher:async()=>Response.json(rows)
  });
  assert.equal(response.status,404);
 }
});
