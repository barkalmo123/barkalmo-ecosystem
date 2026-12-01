create schema if not exists identity_private;

create table if not exists identity_private.product_sso_authorization_codes (
  code_hash text primary key check (code_hash ~ '^[a-f0-9]{64}$'),
  account_id text not null references identity_private.accounts(id) on delete cascade,
  product_id text not null check (product_id in ('community-hub','lms-school')),
  redirect_uri text not null,
  code_challenge text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists product_sso_authorization_codes_expiry_idx
  on identity_private.product_sso_authorization_codes (expires_at);

alter table identity_private.product_sso_authorization_codes enable row level security;
revoke all on identity_private.product_sso_authorization_codes from anon, authenticated;

comment on table identity_private.product_sso_authorization_codes is
  'Single-use, 90-second PKCE authorization codes for registered Barkalmo first-party products. Raw codes are never stored.';
