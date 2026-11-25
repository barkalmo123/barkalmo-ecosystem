/** Protected read-only HR payroll projections; capabilities are checked by the gateway and service. */
export const payrollVisibilityRoutes = Object.freeze([
  Object.freeze({ id:"payroll-team-payment-status", productId:"hr", pathPrefix:"/v1/hr/payroll/payment-status", methods:["GET"], authenticationRequired:true, requiredCapabilities:["hr:payroll:payment-status:read"] }),
  Object.freeze({ id:"payroll-compensation-amounts", productId:"hr", pathPrefix:"/v1/hr/payroll/compensation", methods:["GET"], authenticationRequired:true, requiredCapabilities:["hr:payroll:amounts:read"] })
]);
