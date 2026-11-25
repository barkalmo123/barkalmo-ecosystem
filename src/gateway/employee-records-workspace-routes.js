/** Employee records workspace API declarations. Mount behind trusted session and capability middleware. */
export const employeeRecordsWorkspaceRoutes=Object.freeze([
 {id:"hr-my-employee-record",pathPrefix:"/v1/hr/me/record",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:self-service:use"]},
 {id:"hr-team-employee-records",pathPrefix:"/v1/hr/team/records",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:team:read"]},
 {id:"hr-employee-record-detail",pathPrefix:"/v1/hr/employees",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:employees:read"]}
]);
