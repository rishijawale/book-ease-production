-- Artist contact details for the operator panel. Auth email remains outside public profiles.
create or replace function public.admin_artist_contacts()
returns table(user_id uuid, email text, phone text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, u.email::text,
    coalesce(nullif(btrim(p.phone), ''), nullif(btrim(u.phone), ''))
  from public.profiles p
  join auth.users u on u.id = p.id;
$$;
revoke all on function public.admin_artist_contacts() from public, anon, authenticated;
grant execute on function public.admin_artist_contacts() to service_role;
