insert into support_private.cases(id,reference,customer_account_id,guest_name,guest_email,guest_phone,guest_token_hash,guest_token_expires_at,module_key,category,channel,subject,initial_message,status,assigned_to,internal_note,version,created_at,updated_at)
select id,reference,case when customer_account_id ~* '^[0-9a-f-]{36}$' then customer_account_id::uuid else null end,guest_name,guest_email,guest_phone,guest_token_hash,guest_token_expires_at,'hybrid-cyber','cyber',channel,subject,message,
case when status in ('open','assigned','waiting_customer','resolved','closed') then status else 'open' end,
case when assigned_to ~* '^[0-9a-f-]{36}$' then assigned_to::uuid else null end,internal_note,greatest(version,1),created_at,updated_at
from cyber_private.customer_care_cases
on conflict(id) do nothing;
insert into support_private.messages(id,case_id,author_type,author_account_id,message,created_at)
select id,case_id,case when author_type in ('customer','staff','system') then author_type else 'system' end,
case when author_account_id ~* '^[0-9a-f-]{36}$' then author_account_id::uuid else null end,message,created_at
from cyber_private.customer_care_messages
on conflict(id) do nothing;
grant usage on schema support_private to barkalmo_backend;
grant select,insert,update on support_private.cases,support_private.messages,support_private.settings to barkalmo_backend;