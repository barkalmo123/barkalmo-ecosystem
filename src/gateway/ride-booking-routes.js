export const rideBookingRoutes=Object.freeze([
 Object.freeze({id:"ride-notifications",productId:"book-a-ride",pathPrefix:"/api/ride-notifications",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"ride-customer-booking",productId:"book-a-ride",pathPrefix:"/api/rides",methods:["GET","POST","PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"ride-admin-operations",productId:"book-a-ride",pathPrefix:"/api/admin/rides",methods:["GET","POST","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]})
]);
