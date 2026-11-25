/** Framework-neutral bank statement import endpoint; mount behind finance:reconcile authorization and upload scanning. */
export function financeBankStatementRoutes({statementImport}={}){
 if(!statementImport||typeof statementImport.importStatement!=="function")throw new TypeError("Bank statement import service is required.");
 return Object.freeze([{method:"POST",path:"/v1/finance/bank-statements/import",permission:"finance:reconcile",handler:req=>statementImport.importStatement({actor:req.auth,...req.body})}]);
}
