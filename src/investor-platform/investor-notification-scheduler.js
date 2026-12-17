/** Idempotently queues upcoming and overdue repayment notices through the shared notification service. */
export function createInvestorNotificationScheduler({pool,publishNotification,clock=()=>new Date(),lookaheadDays=7,batchSize=500}={}){
 if(!pool||typeof pool.query!=="function"||typeof publishNotification!=="function")throw new TypeError("Pool and shared notification publisher are required.");
 if(!Number.isInteger(lookaheadDays)||lookaheadDays<1||lookaheadDays>30||!Number.isInteger(batchSize)||batchSize<1||batchSize>2000)throw new TypeError("Reminder scheduler limits are invalid.");
 async function runOnce(){
  const now=clock(),cutoff=new Date(now.getTime()+lookaheadDays*86400000);
  let rows;
  try{
   const q=await pool.query(`select i.id,i.account_id as "accountId",i.installment_number as "installmentNumber",i.due_at as "dueAt",i.total_due_minor as "amountMinor",l.currency,l.id as "loanId"
    from investor_platform_private.investor_loan_installments i
    join investor_platform_private.investor_loans l on l.id=i.loan_id and l.account_id=i.account_id
    where i.status in ('scheduled','overdue') and l.status in ('active','defaulted') and i.due_at<=$1
      and not exists(select 1 from identity_private.notifications n where n.account_id=i.account_id and n.product_id='investor-platform' and n.event_type=case when i.due_at<now() then 'repayment_overdue' else 'repayment_upcoming' end and n.variables->>'repaymentReference'=i.id::text)
    order by i.due_at asc limit $2`,[cutoff.toISOString(),batchSize]);
   rows=q.rows||[];
  }catch(error){if(error?.code==="42P01"||error?.code==="3F000")return{scanned:0,scheduled:0,unavailable:true};throw error;}
  let scheduled=0,failed=0;
  for(const row of rows){
   try{
    const dueAt=new Date(row.dueAt),amountMinor=Number(row.amountMinor),overdue=dueAt<now,eventType=overdue?"repayment_overdue":"repayment_upcoming",stage=overdue?"overdue":"upcoming";
    if(Number.isNaN(dueAt.getTime())||!Number.isSafeInteger(amountMinor)||amountMinor<=0||typeof row.accountId!=="string"||!row.accountId)throw new Error("Installment reminder data is invalid.");
    await publishNotification({accountId:row.accountId,productId:"investor-platform",eventType,eventId:row.id+":"+stage+":"+dueAt.toISOString(),title:overdue?"Loan repayment overdue":"Loan repayment coming due",body:overdue?"A scheduled loan repayment is overdue. Please review your repayment timeline in your Barkalmo Investor workspace.":"A scheduled loan repayment is coming due within the next "+lookaheadDays+" days. Please review your repayment timeline in your Barkalmo Investor workspace.",variables:{currency:row.currency,amountMinor,dueAt:dueAt.toISOString(),loanReference:row.loanId,repaymentReference:row.id,repaymentNumber:Number(row.installmentNumber)}});
    scheduled++;
   }catch{failed++;}
  }
  return{scanned:rows.length,scheduled,failed,unavailable:false};
 }
 return Object.freeze({runOnce});
}
