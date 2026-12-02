/**
 * Bounded worker for releasing expired checkout inventory reservations.
 * Run from a scheduled/cron process using the commerce service-role database pool.
 * It never marks an order paid and never accepts browser-triggered calls.
 */
export function createInventoryReservationExpiryWorker({pool,batchSize=100}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A service-role PostgreSQL pool is required.");
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>1000)throw new TypeError("Batch size must be between 1 and 1000.");
 async function runOnce(){
  const result=await pool.query("select commerce.release_expired_inventory_reservations($1) as expired_count",[batchSize]);
  const count=Number(result.rows?.[0]?.expired_count??0);
  if(!Number.isSafeInteger(count)||count<0||count>batchSize)throw Object.assign(new Error("Reservation expiry returned an invalid count."),{code:"INVALID_EXPIRY_RESULT"});
  return Object.freeze({expired:count,batchSize});
 }
 return Object.freeze({runOnce});
}
