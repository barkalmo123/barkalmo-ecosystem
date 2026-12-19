import {randomUUID} from "node:crypto";
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const categories=new Set(["policy-summary","department-guide","operations-notice"]);
const clean=(value,max)=>typeof value==="string"?value.trim().slice(0,max):"";
export function createOfflineCompanyReferenceService({repository,authorize,clock=()=>new Date(),idFactory=randomUUID}={}){
 if(!repository||typeof authorize!=="function")throw new TypeError("Reference repository and trusted authorization are required.");
 async function requirePermission(actor,permission){if(!actor?.accountId)fail("AUTHENTICATION_REQUIRED","A verified Barkalmo account is required.",401);if(await authorize({actor,permission})!==true)fail("FORBIDDEN","You are not allowed to manage or read these references.",403);}
 function validate(input){const value={category:clean(input?.category,40),title:clean(input?.title,120),summary:clean(input?.summary,500),content:clean(input?.content,4000)};if(!categories.has(value.category)||!value.title||!value.summary||!value.content)fail("INVALID_REFERENCE","Choose an allowed category and provide a title, summary and content within the published limits.");return value;}
 return Object.freeze({
  async createDraft({actor,input}={}){await requirePermission(actor,"offline-company:references:manage");const fields=validate(input);return repository.createDraft({referenceId:idFactory(),...fields,actorAccountId:actor.accountId,occurredAt:clock().toISOString()});},
  async updateDraft({actor,referenceId,input}={}){await requirePermission(actor,"offline-company:references:manage");if(typeof referenceId!=="string"||!referenceId.trim())fail("INVALID_REFERENCE_ID","A reference ID is required.");return repository.updateDraft({referenceId,...validate(input),actorAccountId:actor.accountId,occurredAt:clock().toISOString()});},
  async publish({actor,referenceId}={}){await requirePermission(actor,"offline-company:references:manage");return repository.publish({referenceId,actorAccountId:actor.accountId,occurredAt:clock().toISOString()});},
  async withdraw({actor,referenceId}={}){await requirePermission(actor,"offline-company:references:manage");return repository.withdraw({referenceId,actorAccountId:actor.accountId,occurredAt:clock().toISOString()});},
  async listAdmin({actor}={}){await requirePermission(actor,"offline-company:references:manage");return repository.listAdmin();},
  async listPublished({actor}={}){await requirePermission(actor,"offline-company:access");return repository.listPublished();}
 });
}