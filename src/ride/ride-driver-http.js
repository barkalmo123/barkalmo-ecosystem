import {randomUUID} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const out=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const err=(status,code,message)=>out(status,{error:{code,message}});
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const body=req=>{try{const v=JSON.parse(new TextDecoder().decode(req.body||new Uint8Array()));return obj(v)?v:null;}catch{return null;}};
const transitions={assigned:["accepted","cancelled"],accepted:["driver_arriving","cancelled"],driver_arriving:["in_progress","cancelled"],in_progress:["completed"]};
export function createRideDriverDispatch({pool,resolveAccess,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveAccess!=="function")throw new TypeError("Ride driver database and access services are required.");
 const isAdmin=async actor=>(await resolveAccess({accountId:actor}))?.capabilities?.includes("admin:products:manage")===true;
 return async function dispatch(route,request){
  const actor=request.identity?.subject;if(!actor)return err(401,"AUTHENTICATION_REQUIRED","Sign in to continue.");
  const path=request.pathname||new URL(request.url).pathname;
  if(path==="/api/driver/profile"&&request.method==="GET"){
   const q=await pool.query("select display_name as \"displayName\",phone_number as \"phoneNumber\",vehicle_make_model as \"vehicleMakeModel\",vehicle_registration as \"vehicleRegistration\",vehicle_category as \"vehicleCategory\",verification_status as \"verificationStatus\",availability_status as \"availabilityStatus\" from ride_private.driver_profiles where driver_account_id=$1",[actor]);
   return out(200,{data:{profile:q.rows[0]||null}});
  }
  if(path==="/api/driver/profile"&&request.method==="PUT"){
   const v=body(request);if(!v)return err(400,"INVALID_JSON","Provide valid driver details.");
   const name=typeof v.displayName==="string"?v.displayName.trim():"",phone=typeof v.phoneNumber==="string"?v.phoneNumber.trim():"",vehicle=typeof v.vehicleMakeModel==="string"?v.vehicleMakeModel.trim():"",registration=typeof v.vehicleRegistration==="string"?v.vehicleRegistration.trim().toUpperCase():"",category=v.vehicleCategory;
   if(name.length<2||name.length>100||phone.length<7||phone.length>24||vehicle.length<2||vehicle.length>100||registration.length<2||registration.length>24||!["motorcycle","saloon","suv","van"].includes(category))return err(400,"INVALID_DRIVER_PROFILE","Check your name, phone and vehicle details.");
   const activeTrip=await pool.query("select 1 from ride_private.ride_requests where driver_account_id=$1 and status in ('assigned','accepted','driver_arriving','in_progress') limit 1",[actor]);if(activeTrip.rows[0])return err(409,"ACTIVE_TRIP_PROFILE_LOCKED","Finish or have an administrator resolve your active trip before changing your driver or vehicle profile.");
   try{const q=await pool.query("insert into ride_private.driver_profiles(driver_account_id,display_name,phone_number,vehicle_make_model,vehicle_registration,vehicle_category) values($1,$2,$3,$4,$5,$6) on conflict(driver_account_id) do update set display_name=excluded.display_name,phone_number=excluded.phone_number,vehicle_make_model=excluded.vehicle_make_model,vehicle_registration=excluded.vehicle_registration,vehicle_category=excluded.vehicle_category,verification_status=case when ride_private.driver_profiles.verification_status='approved' then 'pending' else ride_private.driver_profiles.verification_status end,availability_status='offline',approved_by_account_id=null,approved_at=null,updated_at=now() returning verification_status as \"verificationStatus\",availability_status as \"availabilityStatus\"",[actor,name,phone,vehicle,registration,category]);return out(200,{data:{profile:q.rows[0],message:"Profile submitted for verification."}});}catch(e){return err(e.code==="23505"?409:500,e.code==="23505"?"VEHICLE_ALREADY_REGISTERED":"PROFILE_SAVE_FAILED",e.code==="23505"?"That vehicle is already registered.":"Could not save driver profile.");}
  }
  if(path==="/api/driver/location"&&request.method==="PATCH"){
   const v=body(request),lat=Number(v?.latitude),lng=Number(v?.longitude);
   if(!Number.isFinite(lat)||lat < -90||lat > 90||!Number.isFinite(lng)||lng < -180||lng > 180)return err(400,"INVALID_COORDINATES","Provide valid GPS latitude and longitude.");
   const q=await pool.query("update ride_private.driver_profiles set last_latitude=$2,last_longitude=$3,location_updated_at=now(),updated_at=now() where driver_account_id=$1 and verification_status='approved' and availability_status in ('available','busy') returning location_updated_at as \"locationUpdatedAt\"",[actor,lat,lng]);
   return q.rows[0]?out(200,{data:{locationUpdatedAt:q.rows[0].locationUpdatedAt}}):err(409,"DRIVER_LOCATION_DISABLED","Only approved drivers who are online can share location.");
  }
  if(path==="/api/driver/availability"&&request.method==="PATCH"){
   const v=body(request);if(!v||!["available","offline"].includes(v.status))return err(400,"INVALID_AVAILABILITY","Choose available or offline.");
   const q=await pool.query("update ride_private.driver_profiles set availability_status=$2,updated_at=now() where driver_account_id=$1 and verification_status='approved' and availability_status<>'busy' returning availability_status as \"availabilityStatus\"",[actor,v.status]);
   return q.rows[0]?out(200,{data:q.rows[0]}):err(409,"DRIVER_NOT_ELIGIBLE","An approved driver profile is required. Finish your active trip before changing availability.");
  }
  const tripEvents=/^\/api\/driver\/rides\/([0-9a-f-]{36})\/events$/.exec(path);
  if(tripEvents&&request.method==="GET"){
   const owned=await pool.query("select 1 from ride_private.ride_requests where ride_id=$1 and driver_account_id=$2",[tripEvents[1],actor]);
   if(!owned.rows[0])return err(404,"RIDE_NOT_FOUND","Assigned ride not found.");
   const q=await pool.query("select event_type as \"eventType\",previous_status as \"previousStatus\",next_status as \"nextStatus\",reason,created_at as \"createdAt\" from ride_private.ride_events where ride_id=$1 order by created_at asc,event_id asc",[tripEvents[1]]);
   return out(200,{data:{events:q.rows}});
  }
  if(path==="/api/driver/rides"&&request.method==="GET"){
   const q=await pool.query("select ride_id as \"rideId\",pickup_label as \"pickupLabel\",destination_label as \"destinationLabel\",passenger_count as \"passengerCount\",status,requested_at as \"requestedAt\",updated_at as \"updatedAt\" from ride_private.ride_requests where driver_account_id=$1 and status not in ('completed','cancelled') order by requested_at desc limit 50",[actor]);return out(200,{data:{rides:q.rows}});
  }
  const trip=/^\/api\/driver\/rides\/([0-9a-f-]{36})\/status$/.exec(path);
  if(trip&&request.method==="PATCH"){
   const v=body(request),next=v?.status;if(!["accepted","driver_arriving","in_progress","completed"].includes(next))return err(400,"INVALID_RIDE_STATUS","Choose a valid trip status.");
   const client=await pool.connect();let began=false;
   try{await client.query("begin");began=true;const q=await client.query("select status from ride_private.ride_requests where ride_id=$1 and driver_account_id=$2 for update",[trip[1],actor]);const old=q.rows[0];if(!old){await client.query("rollback");began=false;return err(404,"RIDE_NOT_FOUND","Assigned ride not found.");}if(!(transitions[old.status]||[]).includes(next)){await client.query("rollback");began=false;return err(409,"INVALID_RIDE_TRANSITION","That trip status change is not allowed.");}const updated=await client.query("update ride_private.ride_requests set status=$2,completed_at=case when $2='completed' then now() else completed_at end,updated_at=now() where ride_id=$1 returning ride_id as \"rideId\",status,updated_at as \"updatedAt\"",[trip[1],next]);await client.query("insert into ride_private.ride_events(event_id,ride_id,actor_account_id,event_type,previous_status,next_status,metadata) values($1,$2,$3,'status_changed',$4,$5,'{}'::jsonb)",[idFactory(),trip[1],actor,old.status,next]);if(next==="completed")await client.query("update ride_private.driver_profiles d set availability_status=case when d.verification_status='approved' and not exists(select 1 from ride_private.ride_requests r where r.driver_account_id=d.driver_account_id and r.status in ('assigned','accepted','driver_arriving','in_progress')) then 'available' else d.availability_status end,updated_at=now() where d.driver_account_id=$1",[actor]);await client.query("commit");began=false;return out(200,{data:{ride:updated.rows[0]}});}catch(e){if(began){try{await client.query("rollback");}catch{}}return err(500,"TRIP_UPDATE_FAILED","Trip status could not be updated.");}finally{client.release();}
  }
  if(path==="/api/admin/drivers"&&request.method==="GET"){
   if(!await isAdmin(actor))return err(403,"FORBIDDEN","Driver administration permission is required.");
   const q=await pool.query("select driver_account_id as \"driverAccountId\",display_name as \"displayName\",phone_number as \"phoneNumber\",vehicle_make_model as \"vehicleMakeModel\",vehicle_registration as \"vehicleRegistration\",vehicle_category as \"vehicleCategory\",verification_status as \"verificationStatus\",availability_status as \"availabilityStatus\",created_at as \"createdAt\" from ride_private.driver_profiles order by created_at desc limit 200");return out(200,{data:{drivers:q.rows}});
  }
  const verify=/^\/api\/admin\/drivers\/([^/]+)\/verification$/.exec(path);
  if(verify&&request.method==="PATCH"){
   if(!await isAdmin(actor))return err(403,"FORBIDDEN","Driver verification permission is required.");
   const v=body(request),status=v?.status,reason=typeof v?.reason==="string"?v.reason.trim():"";if(!["approved","rejected","suspended"].includes(status)||reason.length<8||reason.length>500)return err(400,"INVALID_VERIFICATION","Select a valid status and provide an audit reason.");
   const driver=decodeURIComponent(verify[1]);const client=await pool.connect();let began=false;
   try{await client.query("begin");began=true;const q=await client.query("update ride_private.driver_profiles set verification_status=$2,availability_status='offline',approved_by_account_id=case when $2='approved' then $3 else null end,approved_at=case when $2='approved' then now() else null end,updated_at=now() where driver_account_id=$1 returning driver_account_id as \"driverAccountId\",verification_status as \"verificationStatus\"",[driver,status,actor]);if(!q.rows[0]){await client.query("rollback");began=false;return err(404,"DRIVER_NOT_FOUND","Driver profile not found.");}await client.query("insert into ride_private.driver_audit_events(event_id,driver_account_id,actor_account_id,action,reason,metadata) values($1,$2,$3,$4,$5,$6::jsonb)",[idFactory(),driver,actor,status,reason,JSON.stringify({})]);await client.query("commit");began=false;return out(200,{data:{driver:q.rows[0]}});}catch(e){if(began){try{await client.query("rollback");}catch{}}return err(500,"DRIVER_VERIFICATION_FAILED","Driver verification could not be updated.");}finally{client.release();}
  }
  return err(404,"ROUTE_NOT_FOUND","Driver endpoint not found.");
 };
}
