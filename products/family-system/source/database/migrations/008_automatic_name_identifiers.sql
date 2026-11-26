-- BFHMS migration 008: automatic readable member and branch identifiers.
-- Internal UUID primary keys remain unchanged; public identifiers are derived from names
-- and a UUID suffix guarantees uniqueness even for identical names.
CREATE OR REPLACE FUNCTION bfhms.make_name_identifier(prefix text, display_name text, row_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT prefix || '-' ||
    COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(coalesce(display_name,'')), '[^a-z0-9]+', '-', 'g')), ''), 'record') ||
    '-' || upper(substr(replace(row_id::text, '-', ''), 1, 8));
$$;

CREATE OR REPLACE FUNCTION bfhms.assign_member_number()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.member_number IS NULL OR trim(NEW.member_number) = '' THEN
    NEW.member_number := bfhms.make_name_identifier('MEM', concat_ws('-', NEW.first_name, NEW.last_name), NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION bfhms.assign_branch_code()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.branch_code IS NULL OR trim(NEW.branch_code) = '' THEN
    NEW.branch_code := bfhms.make_name_identifier('BR', NEW.name, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS family_members_assign_member_number ON bfhms.family_members;
CREATE TRIGGER family_members_assign_member_number
BEFORE INSERT ON bfhms.family_members
FOR EACH ROW EXECUTE FUNCTION bfhms.assign_member_number();

DROP TRIGGER IF EXISTS family_branches_assign_branch_code ON bfhms.family_branches;
CREATE TRIGGER family_branches_assign_branch_code
BEFORE INSERT ON bfhms.family_branches
FOR EACH ROW EXECUTE FUNCTION bfhms.assign_branch_code();

UPDATE bfhms.family_members
SET member_number = bfhms.make_name_identifier('MEM', concat_ws('-', first_name, last_name), id)
WHERE member_number IS NULL OR trim(member_number) = '';

UPDATE bfhms.family_branches
SET branch_code = bfhms.make_name_identifier('BR', name, id)
WHERE branch_code IS NULL OR trim(branch_code) = '';
