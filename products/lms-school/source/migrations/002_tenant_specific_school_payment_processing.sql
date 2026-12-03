alter table public.school_payment_records
  add column if not exists payment_method_id uuid references public.school_payment_methods(id) on delete set null,
  add column if not exists provider_reference text,
  add column if not exists provider_metadata jsonb not null default '{}'::jsonb,
  add column if not exists verified_at timestamptz;

create unique index if not exists school_payment_records_school_reference_uq
  on public.school_payment_records(school_id, reference) where reference is not null;
create unique index if not exists school_payment_records_provider_reference_uq
  on public.school_payment_records(provider_reference) where provider_reference is not null;
create index if not exists school_payment_records_school_invoice_idx
  on public.school_payment_records(school_id, invoice_id, created_at desc);
create index if not exists school_payment_methods_enabled_idx
  on public.school_payment_methods(school_id, enabled);

create or replace function public.confirm_school_payment(
  p_school_id uuid, p_payment_id uuid, p_provider_reference text,
  p_provider_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare payment_row public.school_payment_records%rowtype;
        invoice_row public.school_invoices%rowtype;
begin
  select * into payment_row from public.school_payment_records
   where id=p_payment_id and school_id=p_school_id for update;
  if not found then raise exception 'Payment record not found for this school'; end if;
  if payment_row.status='paid' then
    return jsonb_build_object('ok',true,'already_confirmed',true,'payment_id',payment_row.id);
  end if;
  if payment_row.status<>'pending' then raise exception 'Payment is not pending'; end if;
  if payment_row.invoice_id is null then raise exception 'Payment is not linked to an invoice'; end if;
  select * into invoice_row from public.school_invoices
   where id=payment_row.invoice_id and school_id=p_school_id for update;
  if not found then raise exception 'Invoice does not belong to this school'; end if;
  if payment_row.amount<=0 or payment_row.amount>invoice_row.balance then
    raise exception 'Payment amount is invalid or exceeds the invoice balance';
  end if;
  update public.school_invoices set balance=greatest(0,balance-payment_row.amount),
    status=case when balance-payment_row.amount<=0 then 'paid' else 'partial' end
   where id=invoice_row.id and school_id=p_school_id;
  update public.school_payment_records set status='paid',
    provider_reference=coalesce(p_provider_reference,provider_reference),
    provider_metadata=coalesce(p_provider_metadata,'{}'::jsonb),verified_at=now(),paid_at=now()
   where id=payment_row.id and school_id=p_school_id;
  return jsonb_build_object('ok',true,'already_confirmed',false,'payment_id',payment_row.id,
    'invoice_id',invoice_row.id,'balance',greatest(0,invoice_row.balance-payment_row.amount));
end; $$;
revoke all on function public.confirm_school_payment(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.confirm_school_payment(uuid,uuid,text,jsonb) to service_role;
