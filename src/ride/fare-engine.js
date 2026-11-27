const KEYS=["ride.booking-base","ride.minimum-fare","ride.per-kilometre","ride.waiting-minute"];
const roundMoney=value=>Math.round((value+Number.EPSILON)*100)/100;
function validQuantity(value,name){
 const n=Number(value);
 if(!Number.isFinite(n)||n<0||n>100000)return {error:name};
 return {value:n};
}
export function calculateRideFare({pricing,distanceKm,waitingMinutes=0}={}){
 const distance=validQuantity(distanceKm,"distanceKm"),waiting=validQuantity(waitingMinutes,"waitingMinutes");
 if(distance.error||waiting.error)return {ok:false,code:"INVALID_RIDE_QUANTITY",message:"Distance and waiting time must be non-negative finite numbers."};
 const rows=Array.isArray(pricing)?pricing:[];
 const byKey=new Map(rows.map(row=>[row.service_key,row]));
 const missing=KEYS.filter(key=>{const row=byKey.get(key);return !row||!row.active||!["fixed","free"].includes(row.pricing_mode)||(row.pricing_mode==="fixed"&&(row.amount===null||row.amount===undefined||!Number.isFinite(Number(row.amount))||Number(row.amount)<0));});
 if(missing.length)return {ok:false,code:"RIDE_PRICING_NOT_CONFIGURED",missing,message:"Ride fare pricing is not fully configured. No estimate or booking charge can be calculated."};
 const selected=KEYS.map(key=>byKey.get(key));
 const currencies=[...new Set(selected.map(row=>String(row.currency||"KES").trim().toUpperCase()))];
 if(currencies.length!==1)return {ok:false,code:"RIDE_PRICING_CURRENCY_MISMATCH",message:"Ride fare components must use the same currency."};
 const amount=row=>row.pricing_mode==="free"?0:Number(row.amount);
 const base=amount(byKey.get("ride.booking-base"));
 const minimum=amount(byKey.get("ride.minimum-fare"));
 const distanceCharge=roundMoney(distance.value*amount(byKey.get("ride.per-kilometre")));
 const waitingCharge=roundMoney(waiting.value*amount(byKey.get("ride.waiting-minute")));
 const subtotal=roundMoney(base+distanceCharge+waitingCharge);
 const total=Math.max(minimum,subtotal);
 return {ok:true,currency:currencies[0],distanceKm:distance.value,waitingMinutes:waiting.value,baseFare:base,distanceCharge,waitingCharge,subtotal,minimumFare:minimum,minimumFareAdjustment:roundMoney(total-subtotal),total:roundMoney(total),pricingKeys:KEYS};
}
export async function loadRideFarePricing(pool){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A shared database pool is required.");
 const result=await pool.query("select service_key,pricing_mode,amount,currency,active,version from billing_private.service_pricing where service_key = any($1::text[])",[KEYS]);
 return result.rows||[];
}
export {KEYS as RIDE_FARE_PRICING_KEYS};
