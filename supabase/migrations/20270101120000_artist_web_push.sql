begin;
create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  endpoint text unique not null,
  keys jsonb not null,
  enabled_at timestamptz not null default now()
);
create index push_devices_owner on public.push_devices(user_id);
create table public.push_dispatch (
  device_id uuid references public.push_devices on delete cascade,
  booking_id uuid references public.bookings on delete cascade,
  kind int not null,
  due timestamptz not null,
  attempts int not null default 0,
  retry_at timestamptz default now(),
  primary key(device_id,booking_id,kind,due)
);
create table public.push_config (
  singleton boolean primary key default true check(singleton),
  secret uuid not null default gen_random_uuid(),
  vapid jsonb
);
insert into public.push_config(singleton) values(true);
alter table public.push_devices enable row level security;
alter table public.push_dispatch enable row level security;
alter table public.push_config enable row level security;
revoke all on public.push_devices,public.push_dispatch,public.push_config from public,anon,authenticated;
grant all on public.push_devices,public.push_dispatch,public.push_config to service_role;

-- Evaluate current booking state even on retries. A move or cancellation invalidates old work.
create view public.push_due with (security_invoker=true) as
select d.id device_id,b.id booking_id,t.kind,t.due
from public.push_devices d join public.bookings b on b.user_id=d.user_id
cross join lateral (values
  (0,b.created_at),
  (24,((b.booking_date+b.booking_time) at time zone 'Asia/Kolkata')-interval '24 hours'),
  (2,((b.booking_date+b.booking_time) at time zone 'Asia/Kolkata')-interval '2 hours')
) t(kind,due)
where t.due between greatest(d.enabled_at,b.created_at,now()-interval '10 minutes') and now()
and ((t.kind=0 and b.source='online' and b.status in ('pending','confirmed'))
 or (t.kind>0 and b.status='confirmed'));
revoke all on public.push_due from public,anon,authenticated;
grant select on public.push_due to service_role;

create function public.claim_push() returns table (
 device_id uuid,booking_id uuid,kind int,due timestamptz,endpoint text,keys jsonb
) language sql set search_path='' as $$
 with claimed as (
   update public.push_dispatch j set attempts=j.attempts+1,retry_at=now()+interval '90 seconds'
   where (j.device_id,j.booking_id,j.kind,j.due) in (
     select x.device_id,x.booking_id,x.kind,x.due from public.push_dispatch x
     join public.push_due using(device_id,booking_id,kind,due)
     where x.retry_at<=now() and x.attempts<3 order by x.due limit 40 for update of x skip locked
   ) returning j.*
 )
 select c.device_id,c.booking_id,c.kind,c.due,d.endpoint,d.keys
 from claimed c join public.push_devices d on d.id=c.device_id;
$$;
revoke all on function public.claim_push() from public,anon,authenticated;
grant execute on function public.claim_push() to service_role;

create function public.tick_push() returns void language plpgsql set search_path='' as $$
begin
 delete from public.push_dispatch where due < now()-interval '1 day';
 if not exists(select from public.push_devices) then return; end if;
 insert into public.push_dispatch(device_id,booking_id,kind,due)
 select * from public.push_due on conflict do nothing;
 if exists(select from public.push_dispatch where retry_at<=now() and attempts<3 and due>now()-interval '10 minutes') then
   perform net.http_post(
     url:='https://hmodfneztkgodqqkrkdh.supabase.co/functions/v1/artist-push',
     headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',(select secret from public.push_config)),
     body:='{}'::jsonb,timeout_milliseconds:=55000);
 end if;
end $$;
revoke all on function public.tick_push() from public,anon,authenticated,service_role;
select cron.schedule('bookease-artist-push','* * * * *','select public.tick_push()');
commit;
