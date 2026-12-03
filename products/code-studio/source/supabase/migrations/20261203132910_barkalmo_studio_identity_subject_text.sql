-- Account Centre account IDs are opaque text identifiers, not guaranteed UUIDs.
ALTER TABLE barkalmo_studio.identity_links
  ALTER COLUMN central_user_id TYPE text
  USING central_user_id::text;

ALTER TABLE barkalmo_studio.identity_links
  ADD CONSTRAINT identity_links_central_user_id_length
  CHECK (length(central_user_id) BETWEEN 3 AND 128);
