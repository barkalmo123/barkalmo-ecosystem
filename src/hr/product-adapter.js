import pg from "pg";
import {createPostgresHrRepositories} from "./postgres-repositories.js";
import {createHrPostgresPool} from "./postgres-pool.js";
import {createEmployeeOperations} from "./employee-operations.js";
import {createEmployeeOperationsDispatch} from "./employee-operations-http.js";
import {createDepartmentOperations} from "./department-operations.js";
import {createDepartmentDispatch} from "./department-administration-http.js";

/**
 * HR is a separately persisted product. No central pool is accepted here.
 * Payroll preparation, Careers and collaboration remain fail-closed until
 * their own adapters are supplied.
 */
export async function createProductAdapters({env=process.env,platform}={}){
 if(!platform?.access?.resolveAccess||!platform?.access?.resolveDepartmentScope)throw new TypeError("Trusted central access resolvers are required.");
 const pool=createHrPostgresPool({Pool:pg.Pool,env});
 const repositories=createPostgresHrRepositories({pool});
 const authorization=async({actor,permission})=>{
  const access=await platform.access.resolveAccess({accountId:actor.accountId});
  return Array.isArray(access?.capabilities)&&access.capabilities.includes(permission);
 };
 const audit=event=>repositories.auditRepository.append(event);
 const unavailable=async()=>{throw Object.assign(new Error("Payroll persistence is not configured."),{code:"PAYROLL_UNAVAILABLE"});};
 const payrollRepository={createDraft:unavailable,get:unavailable,submitForApproval:unavailable,recordApprovedPayment:unavailable};
 const employeeOperations=createEmployeeOperations({
  employeeRepository:repositories.employeeRepository,payrollRepository,
  departmentRepository:repositories.departmentRepository,authorization,audit,
  directoryScopeResolver:({actor})=>platform.access.resolveDepartmentScope({accountId:actor.accountId})
 });
 const employeeDispatch=createEmployeeOperationsDispatch({employeeOperations});
 const departmentOperations=createDepartmentOperations({departmentRepository:repositories.departmentRepository,authorization,audit});
 const departmentDispatch=createDepartmentDispatch({departmentOperations});
 const dispatch=async(route,request)=>{
  if(route.id.startsWith("hr-departments-"))return departmentDispatch(route,request);
  return employeeDispatch(route,request);
 };
 return Object.freeze({dispatchers:Object.freeze({hrEmployeeOperations:dispatch})});
}
