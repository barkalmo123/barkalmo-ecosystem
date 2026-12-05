-- Fix PL/pgSQL output-column collisions in invitation acceptance.
-- RETURNS TABLE exposes names such as status and email as variables, so all
-- matching table columns in predicates/expressions must be table-qualified.
CREATE OR REPLACE FUNCTION identity_private.accept_invitation(
  p_token_hash text,
  p_subject text,
  p_email text,
  p_identity_id text,
  p_accepted_at timestamp with time zone
)
RETURNS TABLE(
  id text, email text, display_name text, status text,
  created_at timestamp with time zone, last_seen_at timestamp with time zone,
  verified_at timestamp with time zone, updated_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'identity_private', 'access_private'
AS $function$
DECLARE
  inv identity_private.invitations%rowtype;
  acct identity_private.accounts%rowtype;
  role_row access_private.roles%rowtype;
BEGIN
  SELECT i.* INTO inv
    FROM identity_private.invitations AS i
   WHERE i.token_hash = p_token_hash
     AND i.status = 'pending'
     AND i.expires_at > p_accepted_at
   FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT a.* INTO acct
    FROM identity_private.accounts AS a
   WHERE a.id = inv.account_id
     AND lower(a.email) = lower(p_email)
     AND a.status IN ('active', 'invited')
   FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  IF inv.invitation_kind = 'role' THEN
    SELECT r.* INTO role_row
      FROM access_private.roles AS r
     WHERE r.id = inv.invited_role_id;
    IF NOT FOUND OR role_row.system_managed THEN RETURN; END IF;
    IF role_row.scope = 'department'
       AND inv.invited_department_id IS DISTINCT FROM role_row.department_id THEN
      RETURN;
    END IF;
    IF role_row.scope = 'global' AND inv.invited_department_id IS NOT NULL THEN
      RETURN;
    END IF;

    INSERT INTO access_private.role_assignments(
      account_id, role_id, department_id, assigned_by, reason_hash, assigned_at
    )
    VALUES (
      acct.id, role_row.id, inv.invited_department_id, inv.created_by,
      encode(sha256(convert_to('invitation:' || inv.id, 'UTF8')), 'hex'),
      p_accepted_at
    )
    ON CONFLICT DO NOTHING;
  END IF;

  UPDATE identity_private.invitations AS i
     SET status = 'accepted', consumed_by = p_subject, consumed_at = p_accepted_at
   WHERE i.id = inv.id;

  UPDATE identity_private.accounts AS a
     SET status = 'active',
         verified_at = coalesce(a.verified_at, p_accepted_at),
         updated_at = p_accepted_at
   WHERE a.id = acct.id AND a.status = 'invited'
   RETURNING a.* INTO acct;
  IF NOT FOUND THEN
    SELECT a.* INTO acct
      FROM identity_private.accounts AS a
     WHERE a.id = inv.account_id;
  END IF;

  INSERT INTO identity_private.external_identities(
    id, account_id, provider, provider_subject, linked_by, linked_at
  )
  VALUES (p_identity_id, acct.id, 'supabase-auth', p_subject, p_subject, p_accepted_at)
  ON CONFLICT(provider, provider_subject) DO NOTHING;

  RETURN QUERY
  SELECT acct.id, acct.email, acct.display_name, acct.status,
         acct.created_at, acct.last_seen_at, acct.verified_at, acct.updated_at;
END;
$function$;
