import {createProductAdapters as createHrProductAdapters} from "../hr/product-adapter.js";

/** Mount the first-party HR product only when its dedicated database is configured. */
export async function loadBuiltInHrDispatchers({env=process.env,platform,pool,existing={},createAdapter=createHrProductAdapters,logger=console}={}){
 if(typeof existing.hrEmployeeOperations==="function"||!env.BARKALMO_HR_DATABASE_URL)return Object.freeze({dispatchers:Object.freeze({}),services:Object.freeze({})});
 try{
  const result=await createAdapter({env,platform,pool});
  return Object.freeze({dispatchers:Object.freeze({...result?.dispatchers}),services:Object.freeze({...result?.services})});
 }catch(error){
  logger.warn?.("Dedicated HR adapter was not mounted; HR routes remain unavailable until its database and TLS configuration are valid.",{code:typeof error?.code==="string"?error.code:"HR_ADAPTER_UNAVAILABLE"});
  return Object.freeze({dispatchers:Object.freeze({}),services:Object.freeze({})});
 }
}
