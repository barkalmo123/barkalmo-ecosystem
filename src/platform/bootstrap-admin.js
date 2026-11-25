export async function bootstrapFirstAdministrator({pool,accountId}={}){if(!pool||!accountId)throw new TypeError('Pool and account ID required');return {created:false,configured:false};}
