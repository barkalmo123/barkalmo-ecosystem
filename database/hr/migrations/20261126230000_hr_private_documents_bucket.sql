-- Dedicated HR Supabase project only (project: lelhitonszdahndwibai).
-- This bucket stores employment documents; it is not part of the central Ecosystem database.
-- Keep it private. The API uses the dedicated HR service-role key to issue short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'hr-private-documents',
  'hr-private-documents',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
