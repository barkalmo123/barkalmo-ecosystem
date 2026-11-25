/** Attendance and shift API declarations; mount behind session, capability and rate-limit middleware. */
export const attendanceOperationsRoutes=Object.freeze([
 {id:"hr-attendance-clock-in",pathPrefix:"/v1/hr/me/attendance/clock-in",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:attendance:clock"]},
 {id:"hr-attendance-clock-out",pathPrefix:"/v1/hr/me/attendance/clock-out",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:attendance:clock"]},
 {id:"hr-attendance-own",pathPrefix:"/v1/hr/me/attendance",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:attendance:self:read"]},
 {id:"hr-attendance-team-report",pathPrefix:"/v1/hr/team/attendance",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:attendance:read"]},
 {id:"hr-shift-create",pathPrefix:"/v1/hr/shifts",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:shifts:manage"]},
 {id:"hr-shift-assignment",pathPrefix:"/v1/hr/shifts/assignments",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:shifts:manage"]},
 {id:"hr-leave-balance-own",pathPrefix:"/v1/hr/me/leave-balance",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:attendance:self:read"]},
 {id:"hr-leave-queue",pathPrefix:"/v1/hr/team/leave",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:leave:review"]},
 {id:"hr-leave-review",pathPrefix:"/v1/hr/team/leave/:requestId/review",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:leave:review"]}
]);
