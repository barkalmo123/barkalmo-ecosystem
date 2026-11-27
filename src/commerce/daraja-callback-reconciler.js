import {createHash} from "node:crypto";

export async function reconcileDarajaCallback({pool,request,payload,idFactory}){
 const callback=payload?.Body?.stkCallback,checkoutId=callback?.CheckoutRequestID,merchantId=callback?.MerchantRequestID;
 if(typeof checkoutId!=="string"||typeof merchantId!=="string")return;
 const token=new URLSearchParams(request.search||"").get("token")||"";
 if(!/^[a-f0-9]{64}$/i.test(token))return;
 const tokenHash=createHash("sha256").update(token).digest("hex");
 const found=await pool.query("select payment_attempt_id as id,tenant_id as \"tenantId\",order_id as \"orderId\",amount_minor as \"amountMinor\",currency,provider_merchant_request_id as \"merchantRequestId\",status from commerce.merchant_payment_attempts where provider_checkout_request_id=$1 and callback_token_hash=$2 limit 1",[checkoutId,tokenHash]);
 const attempt=found.rows[0];if(!attempt||attempt.merchantRequestId!==merchantId)return;
 const items=callback.CallbackMetadata?.Item,meta={};if(Array.isArray(items))for(const item of items){if(item&&["Amount","MpesaReceiptNumber","TransactionDate"].includes(item.Name))meta[item.Name]=item.Value;}
 const hash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
 const metadata={resultCode:callback.ResultCode??null,resultDescription:typeof callback.ResultDesc==="string"?callback.ResultDesc.slice(0,240):null,merchantRequestId:merchantId,checkoutRequestId:checkoutId,amount:meta.Amount??null,receiptNumber:typeof meta.MpesaReceiptNumber==="string"?meta.MpesaReceiptNumber.slice(0,32):null,transactionDate:meta.TransactionDate??null};
 const client=await pool.connect();let began=false;
 try{
  await client.query("begin");began=true;
  const locked=await client.query("select payment_attempt_id,tenant_id,order_id,amount_minor,currency,status from commerce.merchant_payment_attempts where payment_attempt_id=$1 for update",[attempt.id]);
  const current=locked.rows[0];if(!current){await client.query("rollback");began=false;return;}
  await client.query("insert into commerce.payment_provider_events(provider_event_row_id,provider,provider_event_id,tenant_id,event_type,payload_sha256,signature_verified,callback_token_verified,verification_key_version,processing_status,safe_metadata,processed_at) values($1,'mpesa',$2,$3,'daraja_stk_callback',$4,false,true,'callback-url-token-v1','received',$5::jsonb,now()) on conflict do nothing",[idFactory(),checkoutId,current.tenant_id,hash,JSON.stringify(metadata)]);
  if(current.status!=="succeeded"&&Number(callback.ResultCode)===0){
   const paidMinor=Number(meta.Amount)*100,receipt=typeof meta.MpesaReceiptNumber==="string"?meta.MpesaReceiptNumber.trim():"";
   if(!Number.isSafeInteger(paidMinor)||paidMinor!==Number(current.amount_minor)||!receipt){
    await client.query("update commerce.merchant_payment_attempts set status='failed',failure_code='CALLBACK_AMOUNT_OR_RECEIPT_MISMATCH',updated_at=now() where payment_attempt_id=$1",[current.payment_attempt_id]);
    await client.query("update commerce.payment_provider_events set processing_status='failed',last_error_code='CALLBACK_AMOUNT_OR_RECEIPT_MISMATCH',processed_at=now() where provider='mpesa' and provider_event_id=$1",[checkoutId]);
   }else{
    const order=await client.query("select order_id,payment_status,total_minor,currency from commerce.orders where order_id=$1 and tenant_id=$2 for update",[current.order_id,current.tenant_id]);
    if(!order.rows[0]||Number(order.rows[0].total_minor)!==Number(current.amount_minor)||String(current.currency||"").trim()!=="KES"||String(order.rows[0].currency||"").trim()!=="KES"||!["unpaid","pending","paid"].includes(order.rows[0].payment_status)){
     await client.query("update commerce.merchant_payment_attempts set status='failed',failure_code='ORDER_RECONCILIATION_FAILED',updated_at=now() where payment_attempt_id=$1",[current.payment_attempt_id]);
     await client.query("update commerce.payment_provider_events set processing_status='failed',last_error_code='ORDER_RECONCILIATION_FAILED',processed_at=now() where provider='mpesa' and provider_event_id=$1",[checkoutId]);
    }else{
     await client.query("update commerce.merchant_payment_attempts set status='succeeded',provider_receipt_number=$2,provider_response_code='0',updated_at=now() where payment_attempt_id=$1",[current.payment_attempt_id,receipt]);
     await client.query("update commerce.orders set payment_status='paid' where order_id=$1 and tenant_id=$2 and payment_status in ('unpaid','pending')",[current.order_id,current.tenant_id]);
     await client.query("insert into commerce.ledger_entries(entry_id,tenant_id,entry_type,direction,amount_minor,currency,status,source_reference,description,occurred_at) values($1,$2,'sale','credit',$3,'KES','posted',$4,$5,now()) on conflict(tenant_id,source_reference,entry_type) do nothing",[idFactory(),current.tenant_id,Number(current.amount_minor),"order:"+current.order_id,"Daraja M-Pesa receipt "+receipt+" for order "+current.order_id]);
     await client.query("update commerce.payment_provider_events set processing_status='processed',processed_at=now() where provider='mpesa' and provider_event_id=$1",[checkoutId]);
    }
   }
  }else if(current.status!=="succeeded"){
   await client.query("update commerce.merchant_payment_attempts set status='failed',failure_code=$2,provider_response_code=$2,updated_at=now() where payment_attempt_id=$1",[current.payment_attempt_id,String(callback.ResultCode??"DARAJA_FAILED").slice(0,80)]);
   await client.query("update commerce.orders set payment_status='unpaid' where order_id=$1 and tenant_id=$2 and payment_status='pending' and not exists(select 1 from commerce.merchant_payment_attempts pa where pa.order_id=$1 and pa.status in ('initiating','pending')) and not exists(select 1 from commerce.manual_payment_submissions ms where ms.order_id=$1 and ms.status='pending')",[current.order_id,current.tenant_id]);
   await client.query("update commerce.payment_provider_events set processing_status='processed',processed_at=now() where provider='mpesa' and provider_event_id=$1",[checkoutId]);
  }
  await client.query("commit");began=false;
 }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
}
