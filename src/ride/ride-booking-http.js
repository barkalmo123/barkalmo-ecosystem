import {randomUUID} from "node:crypto";
import {calculateRideFare,loadRideFarePricing} from "./fare-engine.js";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const isRecord=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
function parseBody(body){try{const value=JSON.parse(new TextDecoder().decode(body||new Uint8Array()));return isRecord(value)?value:null;}catch{return null;}}
function coordinate(value,min,max){if(value===undefined||value===null||value==="")return null;const n=Number(value);return Number.isFinite(n)&&n>=min&&n<=max?n:NaN;}
const transitions={requested:["cancelled"],assigned:["accepted","cancelled"],accepted:["driver_arriving","cancelled"],driver_arriving:["in_progress","cancelled"],in_progress:["completed"]};
export function createRideBookingDispatch({pool,resolveAccess,routeProvider=null,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("The central Ecosystem database pool is required.");
 if(typeof resolveAccess!=="function")throw new TypeError("An access resolver is required.");
 const admin=async actor=>{const access=await resolveAccess({accountId:actor});return access?.capabilities?.includes("admin:products:manage")===true;};
 return async function dispatch(route,request){
  const actor=request.identity?.subject;if(!actor)return fail(401,"AUTHENTICATION_REQUIRED","Sign in to use Book a Ride.");
  const path=request.pathname||new URL(request.url).pathname;
  const estimate=/^\/api\/rides\/([0-9a-f-]{36})\/estimate$/.exec(path);
  if(estimate&&request.method==="POST"){
   const q=await pool.query("select ride_id,pickup_latitude,pickup_longitude,destination_latitude,destination_longitude,status from ride_private.ride_requests where ride_id=$1 and customer_account_id=$2",[estimate[1],actor]);
   const ride=q.rows[0];if(!ride)return fail(404,"RIDE_NOT_FOUND","Ride request not found.");
   if(!["requested","assigned"].includes(ride.status))return fail(409,"RIDE_ESTIMATE_CLOSED","A new estimate is only available before the trip starts.");
   if([ride.pickup_latitude,ride.pickup_longitude,ride.destination_latitude,ride.destination_longitude].some(v=>v===null||v===undefined))return fail(409,"ROUTE_COORDINATES_REQUIRED","Both pickup and destination GPS coordinates are required for a road-distance estimate.");
   if(!routeProvider||routeProvider.configured!==true||typeof routeProvider.getDrivingRoute!=="function")return fail(503,"ROUTING_PROVIDER_NOT_CONFIGURED","Road-distance estimates are unavailable until the administrator configures a routing provider.");
   const route=await routeProvider.getDrivingRoute({pickupLatitude:Number(ride.pickup_latitude),pickupLongitude:Number(ride.pickup_longitude),destinationLatitude:Number(ride.destination_latitude),destinationLongitude:Number(ride.destination_longitude)});
   if(!route?.ok)return fail(503,route?.code||"ROUTE_UNAVAILABLE","A trusted road route could not be calculated. No fare estimate was produced.");
   const pricing=await loadRideFarePricing(pool);
   const fare=calculateRideFare({pricing,distanceKm:route.distanceKm,waitingMinutes:0});
   if(!fare.ok)return reply(409,{error:{code:fare.code,message:fare.message,missing:fare.missing||[]}});
   return reply(200,{data:{rideId:ride.ride_id,route:{distanceKm:Math.round(route.distanceKm*100)/100,durationMinutes:Math.round(route.durationMinutes*10)/10,provider:route.provider},fareEstimate:fare,estimateOnly:true,paymentEnabled:false}});
  }
  const customerCancel=/^\/api\/rides\/([0-9a-f-]{36})\/cancel$/.exec(path);
  if(customerCancel&&request.method==="PATCH"){
   const client=await pool.connect();let began=false;
   try{
    await client.query("begin");began=true;
    const current=await client.query("select status,driver_account_id from ride_private.ride_requests where ride_id=$1 and customer_account_id=$2 for update",[customerCancel[1],actor]);
    const ride=current.rows[0];if(!ride){await client.query("rollback");began=false;return fail(404,"RIDE_NOT_FOUND","Ride request not found.");}
    if(!["requested","assigned"].includes(ride.status)){await client.query("rollback");began=false;return fail(409,"RIDE_CANNOT_BE_CANCELLED","Only a ride that has not started can be cancelled.");}
    const updated=await client.query("update ride_private.ride_requests set status='cancelled',updated_at=now() where ride_id=$1 returning ride_id as \"rideId\",status,updated_at as \"updatedAt\" ",[customerCancel[1]]);
    await client.query("insert into ride_private.ride_events(event_id,ride_id,actor_account_id,event_type,previous_status,next_status,reason,metadata) values($1,$2,$3,'status_changed',$4,'cancelled','Customer cancellation','{}'::jsonb)",[idFactory(),customerCancel[1],actor,ride.status]);
    if(ride.driver_account_id)await client.query("update ride_private.driver_profiles d set availability_status=case when d.verification_status='approved' and not exists(select 1 from ride_private.ride_requests r where r.driver_account_id=d.driver_account_id and r.status in ('assigned','accepted','driver_arriving','in_progress')) then 'available' else d.availability_status end,updated_at=now() where d.driver_account_id=$1",[ride.driver_account_id]);
    await client.query("commit");began=false;return reply(200,{data:{ride:updated.rows[0],paymentEnabled:false}});
   }catch(error){if(began){try{await client.query("rollback");}catch{}}return fail(500,"RIDE_CANCELLATION_FAILED","The ride could not be cancelled.");}finally{client.release();}
  }
  if(path==="/api/rides"&&request.method==="POST"){
   const input=parseBody(request.body);if(!input)return fail(400,"INVALID_JSON","Provide a valid ride request.");
   const pickup=typeof input.pickupLabel==="string"?input.pickupLabel.trim():"";
   const destination=typeof input.destinationLabel==="string"?input.destinationLabel.trim():"";
   const passengers=input.passengerCount===undefined?1:Number(input.passengerCount);
   const pLat=coordinate(input.pickupLatitude,-90,90),pLng=coordinate(input.pickupLongitude,-180,180);
   const dLat=coordinate(input.destinationLatitude,-90,90),dLng=coordinate(input.destinationLongitude,-180,180);
   if(pickup.length<2||pickup.length>240||destination.length<2||destination.length>240||!Number.isInteger(passengers)||passengers<1||passengers>8||[pLat,pLng,dLat,dLng].some(Number.isNaN))return fail(400,"INVALID_RIDE_DETAILS","Provide valid pickup and destination details and 1–8 passengers.");
   if((pLat===null)!==(pLng===null)||(dLat===null)!==(dLng===null))return fail(400,"INCOMPLETE_COORDINATES","Provide both latitude and longitude for each location, or leave both blank.");
   const note=typeof input.customerNote==="string"?input.customerNote.trim().slice(0,500):null;
   const client=await pool.connect();let began=false;const rideId=idFactory();
   try{
    await client.query("begin");began=true;
    const q=await client.query("insert into ride_private.ride_requests(ride_id,customer_account_id,pickup_label,pickup_latitude,pickup_longitude,destination_label,destination_latitude,destination_longitude,passenger_count,customer_note) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning ride_id as \"rideId\",status,pickup_label as \"pickupLabel\",destination_label as \"destinationLabel\",passenger_count as \"passengerCount\",currency,requested_at as \"requestedAt\"",[rideId,actor,pickup,pLat,pLng,destination,dLat,dLng,passengers,note]);
    await client.query("insert into ride_private.ride_events(event_id,ride_id,actor_account_id,event_type,next_status,metadata) values($1,$2,$3,'requested','requested',$4::jsonb)",[idFactory(),rideId,actor,JSON.stringify({passengerCount:passengers})]);
    await client.query("commit");began=false;return reply(201,{data:{ride:q.rows[0],fareStatus:"awaiting_route_and_admin_pricing",paymentEnabled:false}});
   }catch(error){if(began){try{await client.query("rollback");}catch{}}return fail(500,"RIDE_REQUEST_FAILED","The ride request could not be saved.");}finally{client.release();}
  }
  if(path==="/api/rides"&&request.method==="GET"){
   const q=await pool.query("select ride_id as \"rideId\",pickup_label as \"pickupLabel\",destination_label as \"destinationLabel\",passenger_count as \"passengerCount\",status,driver_account_id as \"driverAccountId\",currency,fare_amount as \"fareAmount\",requested_at as \"requestedAt\",updated_at as \"updatedAt\" from ride_private.ride_requests where customer_account_id=$1 order by requested_at desc limit 50",[actor]);
   return reply(200,{data:{rides:q.rows}});
  }
  if(path==="/api/ride-notifications"&&request.method==="GET"){
   const q=await pool.query("select notification_id as \"notificationId\",ride_id as \"rideId\",notification_type as \"type\",title,message,created_at as \"createdAt\",read_at as \"readAt\" from ride_private.ride_notifications where recipient_account_id=$1 order by created_at desc limit 50",[actor]);
   return reply(200,{data:{notifications:q.rows}});
  }
  const markNotification=/^\/api\/ride-notifications\/([0-9a-f-]{36})\/read$/.exec(path);
  if(markNotification&&request.method==="PATCH"){
   const q=await pool.query("update ride_private.ride_notifications set read_at=coalesce(read_at,now()) where notification_id=$1 and recipient_account_id=$2 returning notification_id as \"notificationId\",read_at as \"readAt\"",[markNotification[1],actor]);
   return q.rows[0]?reply(200,{data:{notification:q.rows[0]}}):fail(404,"NOTIFICATION_NOT_FOUND","Notification not found.");
  }
  const customerEvents=/^\/api\/rides\/([0-9a-f-]{36})\/events$/.exec(path);
  const adminEvents=/^\/api\/admin\/rides\/([0-9a-f-]{36})\/events$/.exec(path);
  if((customerEvents||adminEvents)&&request.method==="GET"){
   if(adminEvents&&!await admin(actor))return fail(403,"FORBIDDEN","You do not have permission to view ride history.");
   const ownership=await pool.query(adminEvents?"select 1 from ride_private.ride_requests where ride_id=$1":"select 1 from ride_private.ride_requests where ride_id=$1 and customer_account_id=$2",adminEvents?[adminEvents[1]]:[customerEvents[1],actor]);
   if(!ownership.rows[0])return fail(404,"RIDE_NOT_FOUND","Ride request not found.");
   const eventColumns=adminEvents?"event_type,previous_status,next_status,reason,created_at":"event_type,previous_status,next_status,created_at";const q=await pool.query("select "+eventColumns+" from ride_private.ride_events where ride_id=$1 order by created_at asc,event_id asc",[(customerEvents||adminEvents)[1]]);const events=q.rows.map(row=>({eventType:row.event_type,previousStatus:row.previous_status,nextStatus:row.next_status,...(adminEvents?{reason:row.reason}:{}),createdAt:row.created_at}));
   return reply(200,{data:{events}});
  }
  const own=/^\/api\/rides\/([0-9a-f-]{36})$/.exec(path);
  if(own&&request.method==="GET"){
   const q=await pool.query("select r.ride_id as \"rideId\",r.pickup_label as \"pickupLabel\",r.destination_label as \"destinationLabel\",r.passenger_count as \"passengerCount\",r.status,r.driver_account_id as \"driverAccountId\",r.currency,r.fare_amount as \"fareAmount\",r.fare_breakdown as \"fareBreakdown\",r.requested_at as \"requestedAt\",r.assigned_at as \"assignedAt\",r.completed_at as \"completedAt\",r.updated_at as \"updatedAt\",case when d.verification_status='approved' then jsonb_build_object('displayName',d.display_name,'vehicleMakeModel',d.vehicle_make_model,'vehicleRegistration',d.vehicle_registration,'vehicleCategory',d.vehicle_category,'latitude',case when r.status in ('assigned','accepted','driver_arriving','in_progress') and d.location_updated_at > now()-interval '2 minutes' then d.last_latitude else null end,'longitude',case when r.status in ('assigned','accepted','driver_arriving','in_progress') and d.location_updated_at > now()-interval '2 minutes' then d.last_longitude else null end,'locationUpdatedAt',case when r.status in ('assigned','accepted','driver_arriving','in_progress') and d.location_updated_at > now()-interval '2 minutes' then d.location_updated_at else null end) else null end as \"driver\" from ride_private.ride_requests r left join ride_private.driver_profiles d on d.driver_account_id=r.driver_account_id where r.ride_id=$1 and r.customer_account_id=$2",[own[1],actor]);
   return q.rows[0]?reply(200,{data:{ride:q.rows[0]}}):fail(404,"RIDE_NOT_FOUND","Ride request not found.");
  }
  if(path==="/api/admin/rides"&&request.method==="GET"){
   if(!await admin(actor))return fail(403,"FORBIDDEN","You do not have permission to manage ride requests.");
   const q=await pool.query("select ride_id as \"rideId\",customer_account_id as \"customerAccountId\",driver_account_id as \"driverAccountId\",pickup_label as \"pickupLabel\",destination_label as \"destinationLabel\",passenger_count as \"passengerCount\",status,requested_at as \"requestedAt\" from ride_private.ride_requests where status not in ('completed','cancelled') order by requested_at asc limit 100");
   return reply(200,{data:{rides:q.rows}});
  }
  const assign=/^\/api\/admin\/rides\/([0-9a-f-]{36})\/assign$/.exec(path);
  const update=/^\/api\/admin\/rides\/([0-9a-f-]{36})\/status$/.exec(path);
  if((assign&&request.method==="POST")||(update&&request.method==="PATCH")){
   if(!await admin(actor))return fail(403,"FORBIDDEN","You do not have permission to manage ride requests.");
   const input=parseBody(request.body);if(!input)return fail(400,"INVALID_JSON","Provide a valid update.");
   const reason=typeof input.reason==="string"?input.reason.trim():"";
   if(reason.length<8||reason.length>500)return fail(400,"CHANGE_REASON_REQUIRED","An audit reason of 8 to 500 characters is required.");
   const client=await pool.connect();let began=false;
   try{
    await client.query("begin");began=true;
    const current=await client.query("select status,driver_account_id from ride_private.ride_requests where ride_id=$1 for update",[(assign||update)[1]]);
    const ride=current.rows[0];if(!ride){await client.query("rollback");began=false;return fail(404,"RIDE_NOT_FOUND","Ride request not found.");}
    let nextStatus,driver=ride.driver_account_id,eventType="status_changed";
    if(assign){
     driver=typeof input.driverAccountId==="string"?input.driverAccountId.trim():"";
     if(!driver||driver.length>128||ride.status!=="requested"){await client.query("rollback");began=false;return fail(409,"RIDE_NOT_ASSIGNABLE","Only unassigned ride requests can receive a driver.");}
     const eligible=await client.query("select driver_account_id from ride_private.driver_profiles where driver_account_id=$1 and verification_status='approved' and availability_status='available' for update",[driver]);if(!eligible.rows[0]){await client.query("rollback");began=false;return fail(409,"DRIVER_NOT_ELIGIBLE","Only verified, available drivers can be assigned.");}
     nextStatus="assigned";eventType="assigned";
    }else{
     nextStatus=typeof input.status==="string"?input.status:"";
     if(!(transitions[ride.status]||[]).includes(nextStatus)){await client.query("rollback");began=false;return fail(409,"INVALID_RIDE_TRANSITION","This ride cannot move to the requested status.");}
    }
    const updated=await client.query("update ride_private.ride_requests set driver_account_id=$2,status=$3,assigned_at=case when $3='assigned' then now() else assigned_at end,completed_at=case when $3='completed' then now() else completed_at end,updated_at=now() where ride_id=$1 returning ride_id as \"rideId\",status,driver_account_id as \"driverAccountId\",updated_at as \"updatedAt\" ",[(assign||update)[1],driver,nextStatus]);
    if(assign)await client.query("update ride_private.driver_profiles set availability_status='busy',updated_at=now() where driver_account_id=$1",[driver]);
    await client.query("insert into ride_private.ride_events(event_id,ride_id,actor_account_id,event_type,previous_status,next_status,reason,metadata) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",[idFactory(),(assign||update)[1],actor,eventType,ride.status,nextStatus,reason,JSON.stringify({driverAccountId:driver})]);
    if(update&&["cancelled","completed"].includes(nextStatus)&&ride.driver_account_id)await client.query("update ride_private.driver_profiles d set availability_status=case when d.verification_status='approved' and not exists(select 1 from ride_private.ride_requests r where r.driver_account_id=d.driver_account_id and r.ride_id<>$2 and r.status in ('assigned','accepted','driver_arriving','in_progress')) then 'available' else d.availability_status end,updated_at=now() where d.driver_account_id=$1",[ride.driver_account_id,(assign||update)[1]]);
    await client.query("commit");began=false;return reply(200,{data:{ride:updated.rows[0]}});
   }catch(error){if(began){try{await client.query("rollback");}catch{}}return fail(500,"RIDE_UPDATE_FAILED","The ride could not be updated.");}finally{client.release();}
  }
  return fail(404,"ROUTE_NOT_FOUND","Ride endpoint not found.");
 };
}
