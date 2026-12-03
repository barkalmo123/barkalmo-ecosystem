-- Base schema for the Code Studio server-side account and project records.
-- Central Barkalmo identity links are added by the following ordered migrations.
CREATE SCHEMA IF NOT EXISTS barkalmo_studio;

CREATE TABLE IF NOT EXISTS barkalmo_studio.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS barkalmo_studio.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES barkalmo_studio.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  files jsonb NOT NULL DEFAULT '[]'::jsonb,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE barkalmo_studio.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE barkalmo_studio.projects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON SCHEMA barkalmo_studio FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA barkalmo_studio FROM PUBLIC, anon, authenticated;
