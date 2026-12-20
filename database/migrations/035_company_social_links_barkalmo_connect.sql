-- Add the first-party Barkalmo Connect destination to the centrally managed social links.
ALTER TABLE public.company_social_links
  DROP CONSTRAINT IF EXISTS company_social_links_platform_key_check;

ALTER TABLE public.company_social_links
  ADD CONSTRAINT company_social_links_platform_key_check
  CHECK (platform_key IN ('facebook','instagram','x','linkedin','youtube','tiktok','whatsapp','barkalmo-connect'));

INSERT INTO public.company_social_links
  (platform_key, display_label, handle, destination_url, enabled, sort_order)
VALUES
  ('barkalmo-connect', 'Barkalmo Connect', '@barkalmo', 'https://barkalmo-connect.onrender.com/ecosystem', true, 0)
ON CONFLICT (platform_key) DO UPDATE SET
  display_label = EXCLUDED.display_label,
  handle = EXCLUDED.handle,
  destination_url = EXCLUDED.destination_url,
  enabled = true,
  sort_order = 0,
  updated_at = now();
