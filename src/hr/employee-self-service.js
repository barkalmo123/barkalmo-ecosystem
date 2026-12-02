/**
 * Employee self-service and HR administration boundary.
 * Every employee read is resolved from the verified account session; callers
 * cannot choose another employeeId for personal records.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
const RIGHTS=Object.freeze({
 self:"hr:self-service:use", leaveReview:"hr:leave:review",
 attendanceRead:"hr:attendance:read", onboardingManage:"hr:onboarding:manage",
 payslipRead:"hr:payslips:read"
});
export function createEmployeeSelfService({employeeRepository,leaveRepository,attendanceRepository,payslipRepository,onboardingRepository,authorization,audit,clock=()=>new Date()}={}){
 const required=[employeeRepository,leaveRepository,attendanceRepository,payslipRepository,onboardingRepository];
 if(required.some(x=>!x)||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("All HR repositories, authorization and audit adapters are required.");
 async function permit(actor,right){if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account session required.");let ok=false;try{ok=await authorization({actor,permission:right});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");}
 async function ownEmployee(actor){const employee=await employeeRepository.getByAccountId({accountId:actor.accountId});if(!employee||!["active","on_leave","onboarding"].includes(employee.status))fail("EMPLOYEE_PROFILE_NOT_FOUND","No active employee profile is linked to this account.");return employee;}
 async function log(actor,action,targetId,reason){await audit({actorId:actor.accountId,action,targetId,reason,occurredAt:clock().toISOString()});}
 function dateRange(from,to){if(!text(from)||!text(to))fail("INVALID_DATE_RANGE","Attendance start and end dates are required.");const start=Date.parse(from),end=Date.parse(to);if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||end-start>366*24*60*60*1000)fail("INVALID_DATE_RANGE","Attendance date range is invalid or exceeds 366 days.");return {from:new Date(start).toISOString(),to:new Date(end).toISOString()};}
 return Object.freeze({
  permissions:RIGHTS,
  async dashboard({actor}){await permit(actor,RIGHTS.self);const e=await ownEmployee(actor);const [leave,onboarding]=await Promise.all([leaveRepository.listForEmployee({employeeId:e.id,limit:10}),onboardingRepository.getChecklist({employeeId:e.id})]);return Object.freeze({employee:{id:e.id,displayName:e.displayName,departmentId:e.departmentId,jobTitle:e.jobTitle,status:e.status},leaveRequests:leave,onboarding});},
  async requestLeave({actor,leaveType,startDate,endDate,reason}){await permit(actor,RIGHTS.self);const e=await ownEmployee(actor);if(!text(leaveType)||!text(startDate)||!text(endDate)||!text(reason))fail("INVALID_LEAVE_REQUEST","Leave type, dates and reason are required.");const start=new Date(startDate),end=new Date(endDate);if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<start)fail("INVALID_DATE_RANGE","Leave dates are invalid.");const saved=await leaveRepository.create({employeeId:e.id,departmentId:e.departmentId,createdBy:actor.accountId,leaveType,startDate:start.toISOString(),endDate:end.toISOString(),reason,status:"pending",createdAt:clock().toISOString()});await log(actor,"hr.leave_requested",saved.id,"Employee leave request");return saved;},
  async myAttendance({actor,from,to}){await permit(actor,RIGHTS.self);const e=await ownEmployee(actor);const range=dateRange(from,to);return attendanceRepository.listForEmployee({employeeId:e.id,...range,limit:100});},
  async myPayslips({actor}){await permit(actor,RIGHTS.self);const e=await ownEmployee(actor);return payslipRepository.listForEmployee({employeeId:e.id,limit:24});},
  async reviewLeave({actor,requestId,decision,reason,expectedVersion}){await permit(actor,RIGHTS.leaveReview);if(!text(requestId)||!["approved","declined"].includes(decision)||!text(reason)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("INVALID_LEAVE_DECISION","Request, decision, positive expected version and reason are required.");const current=await leaveRepository.get({requestId});if(!current||current.status!=="pending")fail("LEAVE_NOT_PENDING","Only pending leave requests can be reviewed.");const updated=await leaveRepository.review({requestId,decision,reason,reviewedBy:actor.accountId,expectedVersion,reviewedAt:clock().toISOString()});if(updated)await log(actor,"hr.leave_reviewed",requestId,reason);return updated;},
  async attendanceReport({actor,from,to,departmentId}){await permit(actor,RIGHTS.attendanceRead);if(!text(from)||!text(to))fail("INVALID_DATE_RANGE","Report start and end are required.");return attendanceRepository.report({from,to,departmentId});},
  async updateOnboardingChecklist({actor,employeeId,items,reason}){await permit(actor,RIGHTS.onboardingManage);if(!text(employeeId)||!Array.isArray(items)||!text(reason))fail("INVALID_CHECKLIST","Employee, checklist and audit reason are required.");for(const item of items)if(!obj(item)||!text(item.id)||typeof item.completed!=="boolean")fail("INVALID_CHECKLIST_ITEM","Each item needs an id and completion state.");const saved=await onboardingRepository.updateChecklist({employeeId,items,updatedBy:actor.accountId});await log(actor,"hr.onboarding_updated",employeeId,reason);return saved;}
 });
}
