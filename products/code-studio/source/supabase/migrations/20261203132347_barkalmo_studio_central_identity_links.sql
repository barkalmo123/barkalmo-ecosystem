CREATE TABLE IF NOT EXISTS barkalmo_studio.identity_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  central_user_id uuid NOT NULL,
  local_user_id uuid NOT NULL
    REFERENCES barkalmo_studio.users(id) ON DELETE RESTRICT,
  central_email text NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now(),
  link_method text NOT NULL DEFAULT 'barkalmo_account_centre',
  CONSTRAINT identity_links_central_user_id_key UNIQUE (central_user_id),
  CONSTRAINT identity_links_local_user_id_key UNIQUE (local_user_id),
  CONSTRAINT identity_links_central_email_nonempty CHECK (length(btrim(central_email)) > 0),
  CONSTRAINT identity_links_link_method_nonempty CHECK (length(btrim(link_method)) > 0)
);

ALTER TABLE barkalmo_studio.identity_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE barkalmo_studio.identity_links FROM PUBLIC, anon, authenticated;
