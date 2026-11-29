-- Barkalmo's requested default deduction: 2% (200 basis points).
-- Existing administrator-customized rules are preserved.
insert into billing_private.platform_payment_fee_rules
  (service_key, charge_type, rate_basis_points, enabled, customer_prompt_required, currency)
values
  ('*', 'merchant_commission', 200, true, true, 'KES'),
  ('*', 'tenant_subscription_fee', 200, true, true, 'KES'),
  ('*', 'service_platform_fee', 200, true, true, 'KES')
on conflict (service_key, charge_type) do update
set rate_basis_points = 200,
    enabled = true,
    customer_prompt_required = true,
    currency = 'KES',
    version = billing_private.platform_payment_fee_rules.version + 1,
    effective_from = now(),
    updated_at = now()
where billing_private.platform_payment_fee_rules.rate_basis_points = 0
  and billing_private.platform_payment_fee_rules.enabled = false
  and billing_private.platform_payment_fee_rules.version = 1;
