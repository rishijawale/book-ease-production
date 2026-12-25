-- BookEase platform operators. Studio ownership and Solo access do not confer admin access.
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from public, anon, authenticated;
grant select on public.platform_admins to service_role;

insert into public.platform_admins (user_id) values
  ('f8756a63-fc3e-47a4-96de-6cbe19f60cea'),
  ('76ac5db8-7993-4191-9dcc-470e208e2c44')
on conflict (user_id) do nothing;
