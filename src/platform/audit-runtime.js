import { createPostgresAuditRepository } from "../audit/postgres-audit-repository.js";
import { createAuditSecurityService } from "../audit/audit-security-service.js";
import { createPostgresProducerVerifier } from "../audit/postgres-producer-verifier.js";
import { createAuditSecurityDispatch } from "../audit/audit-security-http.js";
import { createPlatformPostgresPool, checkDatabaseReadiness } from "./postgres-pool.js";
export function createAuditPlatformRuntime({Pool,env=process.env,resolveSecret,resolveAccess,resolveDepartmentScope}={}) {
 const pool=createPlatformPostgresPool({Pool,env});
 const repository=createPostgresAuditRepository({pool});
 const verifyProducer=createPostgresProducerVerifier({pool,resolveSecret});
 const service=createAuditSecurityService({repository,verifyProducer,resolveAccess,resolveDepartmentScope});
 return Object.freeze({pool,repository,service,dispatch:createAuditSecurityDispatch({service}),ready:()=>checkDatabaseReadiness(pool),close:()=>pool.end()});
}
