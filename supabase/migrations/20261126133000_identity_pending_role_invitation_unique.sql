create unique index if not exists identity_one_pending_invitation_per_account_role_idx
on identity_private.invitations(account_id,invited_role_id)
where status='pending' and invited_role_id is not null;