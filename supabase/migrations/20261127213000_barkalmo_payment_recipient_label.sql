update billing_private.payment_provider_settings
set configuration=jsonb_set(coalesce(configuration,'{}'::jsonb),'{accountName}',to_jsonb(coalesce(nullif(configuration->>'accountName',''),'Barkalmo account')),true),
    updated_at=now(),version=version+1
where provider_key='paystack';