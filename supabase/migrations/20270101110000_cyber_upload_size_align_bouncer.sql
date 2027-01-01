-- Keep Cyber customer uploads within the shared Bouncer scanner's 8 MiB limit.
-- Files larger than this cannot be scanned synchronously and must not enter staff processing.
do $$
begin
  update storage.buckets
     set file_size_limit = 8388608
   where id = 'cyber-customer-uploads';
  if not found then
    raise exception 'Required storage bucket cyber-customer-uploads does not exist';
  end if;
end
$$;
