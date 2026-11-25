/** Framework-neutral routes; mount behind authenticated gateway and finance permissions. */
export function financeAccountingRoutes({ledger,reconciliation}={}){
 if(!ledger||!reconciliation)throw new TypeError("Journal and reconciliation services are required.");
 return Object.freeze([
  {method:"POST",path:"/v1/finance/journals",permission:ledger.permissions.post,handler:req=>ledger.postJournal({actor:req.auth,...req.body})},
  {method:"POST",path:"/v1/finance/journals/:journalId/reversal",permission:ledger.permissions.reverse,handler:req=>ledger.reverseJournal({actor:req.auth,journalId:req.params.journalId,...req.body})},
  {method:"POST",path:"/v1/finance/reconciliation/matches",permission:reconciliation.permissions.reconcile,handler:req=>reconciliation.match({actor:req.auth,...req.body})},
  {method:"GET",path:"/v1/finance/reconciliation/exceptions",permission:reconciliation.permissions.read,handler:req=>reconciliation.exceptions({actor:req.auth,limit:Number(req.query.limit??100)})}
 ]);
}
