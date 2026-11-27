export const rideDriverRoutes=Object.freeze([
 Object.freeze({id:"ride-driver-profile",productId:"book-a-ride",pathPrefix:"/api/driver/profile",methods:["GET","PUT"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"ride-driver-location",productId:"book-a-ride",pathPrefix:"/api/driver/location",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"ride-driver-availability",productId:"book-a-ride",pathPrefix:"/api/driver/availability",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"ride-driver-trips",productId:"book-a-ride",pathPrefix:"/api/driver/rides",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"ride-admin-drivers",productId:"book-a-ride",pathPrefix:"/api/admin/drivers",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]})
]);
