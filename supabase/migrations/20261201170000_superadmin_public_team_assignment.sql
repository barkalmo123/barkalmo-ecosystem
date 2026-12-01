-- Superadmin explicitly assigns public management roles; job-title text is never used to infer authority.
ALTER TABLE hr_private.employees
  ADD COLUMN IF NOT EXISTS public_team_role_key text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'hr_private.employees'::regclass
      AND conname = 'employees_public_team_role_key_check'
  ) THEN
    ALTER TABLE hr_private.employees
      ADD CONSTRAINT employees_public_team_role_key_check
      CHECK (public_team_role_key IS NULL OR public_team_role_key IN
        ('department_head','customer_care','system_troubleshooter'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.sync_company_public_team_from_employee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, hr_private
AS $$
DECLARE
  v_department text;
  v_actor uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.company_public_team
       SET published = false, updated_at = now()
     WHERE source_employee_id = OLD.id;
    RETURN OLD;
  END IF;

  v_actor := COALESCE(NEW.updated_by, NEW.created_by, '00000000-0000-0000-0000-000000000000'::uuid);

  IF NEW.public_team_role_key IS NULL OR lower(COALESCE(NEW.status,'')) <> 'active' THEN
    UPDATE public.company_public_team
       SET published = false, updated_by = v_actor, updated_at = now()
     WHERE source_employee_id = NEW.id;
    RETURN NEW;
  END IF;

  SELECT d.name INTO v_department
    FROM hr_private.departments d
   WHERE d.id = NEW.department_id
     AND d.archived_at IS NULL
   LIMIT 1;

  INSERT INTO public.company_public_team
    (role_key, display_name, job_title, department_name, sort_order, published, updated_by, source_employee_id)
  VALUES
    (NEW.public_team_role_key, NEW.display_name, NEW.job_title, COALESCE(v_department,''), 100, true, v_actor, NEW.id)
  ON CONFLICT (source_employee_id) WHERE source_employee_id IS NOT NULL
  DO UPDATE SET
    role_key = EXCLUDED.role_key,
    display_name = EXCLUDED.display_name,
    job_title = EXCLUDED.job_title,
    department_name = EXCLUDED.department_name,
    published = true,
    updated_by = EXCLUDED.updated_by,
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS company_public_team_employee_sync ON hr_private.employees;
CREATE TRIGGER company_public_team_employee_sync
AFTER INSERT OR UPDATE OF display_name, job_title, department_id, status, updated_by, public_team_role_key
ON hr_private.employees
FOR EACH ROW
EXECUTE FUNCTION public.sync_company_public_team_from_employee();

DROP TRIGGER IF EXISTS company_public_team_employee_delete_sync ON hr_private.employees;
CREATE TRIGGER company_public_team_employee_delete_sync
AFTER DELETE ON hr_private.employees
FOR EACH ROW
EXECUTE FUNCTION public.sync_company_public_team_from_employee();

REVOKE ALL ON FUNCTION public.sync_company_public_team_from_employee() FROM PUBLIC, anon, authenticated;
