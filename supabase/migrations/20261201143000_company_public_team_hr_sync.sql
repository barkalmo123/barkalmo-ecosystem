-- Keep approved public management roles synchronized with HR employee lifecycle.
-- Only active employees with an explicitly matching public-facing title are published.
ALTER TABLE public.company_public_team
  ADD COLUMN IF NOT EXISTS source_employee_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS company_public_team_source_employee_uidx
  ON public.company_public_team(source_employee_id)
  WHERE source_employee_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sync_company_public_team_from_employee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, hr_private
AS $$
DECLARE
  v_role_key text;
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
  v_role_key := CASE
    WHEN lower(COALESCE(NEW.job_title,'')) ~ '(customer[[:space:]-]*care|customer[[:space:]-]*support)' THEN 'customer_care'
    WHEN lower(COALESCE(NEW.job_title,'')) ~ '(system[[:space:]-]*troubleshooter|technical[[:space:]-]*troubleshooter)' THEN 'system_troubleshooter'
    WHEN lower(COALESCE(NEW.job_title,'')) ~ '(^|[[:space:]])(departmental[[:space:]]+head|department[[:space:]]+head|head[[:space:]]+of)([[:space:]]|$)' THEN 'department_head'
    ELSE NULL
  END;

  IF v_role_key IS NULL OR lower(COALESCE(NEW.status,'')) <> 'active' THEN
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
    (v_role_key, NEW.display_name, NEW.job_title, COALESCE(v_department,''), 100, true, v_actor, NEW.id)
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
AFTER INSERT OR UPDATE OF display_name, job_title, department_id, status, updated_by
ON hr_private.employees
FOR EACH ROW
EXECUTE FUNCTION public.sync_company_public_team_from_employee();

DROP TRIGGER IF EXISTS company_public_team_employee_delete_sync ON hr_private.employees;
CREATE TRIGGER company_public_team_employee_delete_sync
AFTER DELETE ON hr_private.employees
FOR EACH ROW
EXECUTE FUNCTION public.sync_company_public_team_from_employee();

REVOKE ALL ON FUNCTION public.sync_company_public_team_from_employee() FROM PUBLIC, anon, authenticated;
