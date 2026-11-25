grant usage on schema auth to barkalmo_backend;
drop policy if exists barkalmo_backend_session_lookup on auth.sessions;
create policy barkalmo_backend_session_lookup on auth.sessions
 for select to barkalmo_backend using (true);
