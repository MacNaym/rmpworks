/**
 * B14 dormant, dependency-injected backend adapter for a verified lead magnet.
 * There is NO active HTTP route for these functions: no real grant is issued
 * without a separately approved SQL migration and private test activation.
 * Never send the raw email or grant token to the DB or application logs.
 */
import {issueEmailVerification,sha256Token} from "./creator-email-verification.ts";
import {renderVerifiedLeadMagnet} from "./creator-resource-delivery.ts";
import type {ApprovedResource} from "./creator-resource-delivery.ts";

export type GrantDb={
 supabaseUrl:string;
 serviceKey:string;
 authorizedByServer:boolean;
};
export type GrantResult=
 {status:"issued";downloadToken:string}|
 {status:"invalid"|"disabled"|"unavailable"};
export type DownloadResult=Response;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validDb=(db:GrantDb)=>db?.authorizedByServer===true&&
 typeof db.supabaseUrl==="string"&&/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(db.supabaseUrl)&&
 typeof db.serviceKey==="string"&&db.serviceKey.length>=32;
const headers=(db:GrantDb)=>({
 apikey:db.serviceKey,authorization:"Bearer "+db.serviceKey,
 "content-type":"application/json","cache-control":"no-store"
});
const unavailable=()=>new Response("Risorsa non disponibile.",{status:404,headers:{
 "content-type":"text/plain; charset=utf-8","cache-control":"private, no-store",
 "x-robots-tag":"noindex,nofollow","x-content-type-options":"nosniff",
 "referrer-policy":"no-referrer"
}});

/**
 * A future operator-approved POST handler must perform origin + Turnstile +
 * durable rate limits before calling this method. NOT called from a GET.
 * The SQL RPC atomically validates/consumes the email digest and creates a
 * single independent download grant. If it returns false, raw grant is lost.
 */
export async function confirmEmailAndIssueDownload(
 db:GrantDb,emailToken:unknown,
 {enabled=false,fetcher=fetch}:{enabled?:boolean;fetcher?:typeof fetch}={}
):Promise<GrantResult>{
 if(enabled!==true)return {status:"disabled"};
 if(typeof emailToken!=="string"||!tokenPattern.test(emailToken))
  return {status:"invalid"};
 if(!validDb(db))return {status:"unavailable"};
 try{
  const emailDigest=await sha256Token(emailToken);
  const grant=await issueEmailVerification(); // independent cryptographic token
  const response=await fetcher(db.supabaseUrl.replace(/\/$/,"")+
   "/rest/v1/rpc/creator_verify_email_and_create_grant",{
    method:"POST",headers:headers(db),
    body:JSON.stringify({p_email_digest:emailDigest,p_grant_digest:grant.tokenDigest}),
    signal:AbortSignal.timeout(5000)
   });
  if(!response.ok)return {status:"unavailable"};
  const result=await response.json();
  return result===true?{status:"issued",downloadToken:grant.token}:
   result===false?{status:"invalid"}:{status:"unavailable"};
 }catch{return {status:"unavailable"};}
}

/**
 * Future POST-only download redemption. A one-use grant digest is consumed
 * atomically by the database and joined to the current tenant/publication.
 * No caller-supplied tenant or magnet ID is trusted.
 */
export async function redeemGrantedDownload(
 db:GrantDb,downloadToken:unknown,
 {enabled=false,fetcher=fetch}:{enabled?:boolean;fetcher?:typeof fetch}={}
):Promise<DownloadResult>{
 if(enabled!==true||typeof downloadToken!=="string"||
    !tokenPattern.test(downloadToken)||!validDb(db))return unavailable();
 try{
  const digest=await sha256Token(downloadToken);
  const response=await fetcher(db.supabaseUrl.replace(/\/$/,"")+
   "/rest/v1/rpc/creator_redeem_download_grant",{
    method:"POST",headers:headers(db),
    body:JSON.stringify({p_grant_digest:digest}),
    signal:AbortSignal.timeout(5000)
   });
  if(!response.ok)return unavailable();
  const values=await response.json();
  if(!Array.isArray(values)||values.length!==1)return unavailable();
  const item=values[0] as Record<string,unknown>;
  if(!item||typeof item!=="object"||
    typeof item.creator_account_id!=="string"||!uuid.test(item.creator_account_id)||
    typeof item.magnet_id!=="string"||!uuid.test(item.magnet_id)||
    typeof item.creator_name!=="string"||typeof item.title!=="string"||
    typeof item.subtitle!=="string"||typeof item.content!=="string"||
    (item.format!=="checklist"&&item.format!=="mini_guide"))return unavailable();
  const resource:ApprovedResource={
   creatorId:item.creator_account_id,magnetId:item.magnet_id,
   creatorName:item.creator_name,format:item.format,
   title:item.title,subtitle:item.subtitle,content:item.content,
   status:"approved"
  };
  return renderVerifiedLeadMagnet({
   releaseEnabled:true,creatorPublished:true,emailVerified:true,
   downloadGrantValid:true,tenantId:resource.creatorId,magnetId:resource.magnetId
  },resource);
 }catch{return unavailable();}
}
