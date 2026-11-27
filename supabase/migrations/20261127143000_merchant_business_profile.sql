-- Merchant-owned business profile details, editable from the merchant workspace.
alter table commerce.merchant_tenants
  add column if not exists business_description text not null default '',
  add column if not exists business_city text not null default '',
  add column if not exists business_address text not null default '',
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists website_url text,
  add column if not exists logo_url text;

update commerce.merchant_tenants t
   set trading_name=coalesce(nullif(t.trading_name,''),a.business_name),
       legal_business_name=coalesce(nullif(t.legal_business_name,''),a.legal_business_name,a.business_name),
       country_code=coalesce(nullif(t.country_code,''),a.country_code),
       default_currency=coalesce(nullif(t.default_currency,''),a.preferred_currency),
       business_description=coalesce(nullif(t.business_description,''),coalesce(a.business_description,'')),
       business_city=coalesce(nullif(t.business_city,''),coalesce(a.business_city,'')),
       contact_email=coalesce(nullif(t.contact_email,''),a.contact_email),
       contact_phone=coalesce(nullif(t.contact_phone,''),a.contact_phone)
  from commerce.merchant_applications a
 where a.application_id=t.application_id;

comment on column commerce.merchant_tenants.business_address is
  'Merchant-maintained public business address; merchants should omit private residential details.';
comment on column commerce.merchant_tenants.logo_url is
  'HTTPS URL for the merchant brand logo displayed on their storefront.';
