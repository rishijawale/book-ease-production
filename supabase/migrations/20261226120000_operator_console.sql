create table public.ops_config (
 id boolean primary key default true check(id), notice text default '', maintenance boolean default false,
 support boolean default true, promos boolean default true
);
insert into public.ops_config default values;
create table public.ops_artists (
 id uuid primary key references auth.users on delete cascade, test boolean default false, paused boolean default false
);
insert into public.ops_artists(id,test) select id,true from auth.users where id='6eec73af-ced2-4c1a-aafe-4c242dfc5e20';
create table public.ops_cases (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 body text not null, reply text default '', status text default 'open', created_at timestamptz default now()
);
create table public.ops_codes (
 code text primary key, days int not null check(days between 1 and 365), cap int not null check(cap between 1 and 10000),
 expires timestamptz not null, enabled boolean default true, issuer uuid not null references auth.users
);
create table public.ops_claims (
 code text references public.ops_codes, user_id uuid references auth.users on delete cascade, primary key(code,user_id)
);
alter table public.ops_config enable row level security;
alter table public.ops_artists enable row level security;
alter table public.ops_cases enable row level security;
alter table public.ops_codes enable row level security;
alter table public.ops_claims enable row level security;
revoke all on public.ops_config, public.ops_artists, public.ops_cases, public.ops_codes, public.ops_claims from public, anon, authenticated;

create function public.studio_tools(op text default 'read', val text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); cfg public.ops_config; c public.ops_codes;
begin
 if me is null then raise exception 'Sign in required'; end if;
 select * into cfg from public.ops_config;
 if op='ticket' and cfg.support and length(trim(val)) between 3 and 1000 then
  if (select count(*) from public.ops_cases where user_id=me and status='open')>=5 then raise exception 'Please wait for an open request to be resolved'; end if;
  insert into public.ops_cases(user_id,body) values(me,trim(val));
 elsif op='redeem' and cfg.promos then
  select * into c from public.ops_codes where code=upper(trim(val)) and enabled and expires>now() for update;
  if not found or (select count(*) from public.ops_claims where code=c.code)>=c.cap then raise exception 'Code invalid, expired or exhausted'; end if;
  perform 1 from public.profiles where id=me for update;
  if exists(select 1 from public.ops_claims where code=c.code and user_id=me) or exists(select 1 from public.admin_complimentary_access where user_id=me and revoked_at is null and expires_at>now()) or public.get_user_entitlement(me)->>'plan'='solo' then raise exception 'Code already used or Solo already active'; end if;
  insert into public.ops_claims values(c.code,me);
  perform public.admin_manage_artist(c.issuer,me,'grant_solo',jsonb_build_object('days',c.days,'reason','Promo code '||c.code));
 elsif op is distinct from 'read' then raise exception 'Action unavailable'; end if;
 return to_jsonb(cfg)||jsonb_build_object('admin',exists(select 1 from public.platform_admins where user_id=me),'paused',exists(select 1 from public.ops_artists where id=me and paused),'tickets',(select jsonb_agg(t order by created_at desc) from public.ops_cases t where user_id=me));
end $$;

create function public.operator_console(op text default 'read', args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); target uuid:=(args->>'artist')::uuid; item uuid:=(args->>'id')::uuid;
 val text:=trim(args->>'value'); n int; affected int; b public.bookings; ids uuid[];
begin
 if not exists(select 1 from public.platform_admins where user_id=me) then raise exception 'Admin only'; end if;
 if op='read' then
 return jsonb_build_object(
 'config',(select to_jsonb(c) from public.ops_config c),
 'charges',(select jsonb_agg(t) from (
 select distinct on (coalesce(e.cf_payment_id,e.payment_id)) o.user_id,e.created_at,
 round((e.payload#>>'{data,payment_amount}')::numeric*100) as paise
 from public.billing_events e join public.billing_orders o on o.cashfree_subscription_id=e.cashfree_subscription_id
 where e.event_type='SUBSCRIPTION_PAYMENT_SUCCESS' and upper(e.payload#>>'{data,payment_type}')='CHARGE'
 and coalesce(e.cf_payment_id,e.payment_id) is not null and e.payload#>>'{data,payment_amount}' ~ '^[0-9]+([.][0-9]+)?$'
 and e.created_at>now()-interval '30 days' order by coalesce(e.cf_payment_id,e.payment_id),e.created_at)t),
 'flags',(select jsonb_agg(f) from public.ops_artists f),
 'cases',(select jsonb_agg(t order by created_at desc) from public.ops_cases t),
 'codes',(select jsonb_agg(to_jsonb(c)||jsonb_build_object('used',(select count(*) from public.ops_claims where code=c.code))) from public.ops_codes c),
 'clients',(select jsonb_agg(t) from (select id,user_id,name,email,phone from public.clients order by created_at desc limit 1000)t),
 'appointments',(select jsonb_agg(t) from (select id,user_id,client_id,client_name,client_phone,booking_date,booking_time,service_name,status,amount,advance_paid,updated_at from public.bookings order by booking_date desc limit 1000)t),
 'people',(select jsonb_agg(t) from (select u.id,u.last_sign_in_at,s.trial_ends_at,s.next_charge_at,coalesce(w.enabled,false) as reminders from auth.users u left join public.subscriptions s on s.user_id=u.id left join public.whatsapp_reminder_settings w on w.user_id=u.id)t),
 'plans',(select jsonb_agg(t) from (select id,name,price_paise,active,features from public.plans)t),
 'jobs',(select jsonb_agg(t) from (select id,user_id,event_type,recipient_role,status,error_code,updated_at,due_at,booking_id from public.whatsapp_reminder_jobs order by updated_at desc limit 1000)t)
 );
 end if;
 if target is not null and not exists(select 1 from public.profiles where id=target) then raise exception 'Artist missing'; end if;
 if op in ('test','pause') then
  if op='pause' and exists(select 1 from public.platform_admins where user_id=target) then raise exception 'Cannot pause admin'; end if;
  insert into public.ops_artists(id) values(target) on conflict do nothing;
  update public.ops_artists set test=case when op='test' then val::boolean else test end, paused=case when op='pause' then val::boolean else paused end where id=target;
 elsif op='trial' then if val is null or val::int not between 1 and 90 then raise exception 'Invalid days'; end if;
  update public.subscriptions set trial_ends_at=greatest(now(),trial_ends_at)+make_interval(days=>val::int) where user_id=target and status='trialing' and cashfree_subscription_id is null;
  if not found then raise exception 'Only unpaid trials can be extended'; end if;
 elsif op='reminders' then
  insert into public.whatsapp_reminder_settings(user_id,enabled) values(target,val::boolean) on conflict(user_id) do update set enabled=excluded.enabled;
  perform public.sync_booking_whatsapp_reminders(id) from public.bookings where user_id=target and booking_date>=current_date;
 elsif op='retry' then
  update public.whatsapp_reminder_jobs set status='pending',attempts=0,claim_token=null,lease_until=null,error_code=null,next_attempt_at=now(),updated_at=now()
  where id=item and user_id=target and status='failed' and event_type='reminder' and appointment_at>now() and booking_revision=(select whatsapp_revision from public.bookings where id=booking_id and user_id=target);
  if not found then raise exception 'Only current failed reminders for future appointments can be retried'; end if;
 elsif op in ('move','cancel','confirm') then
  select * into b from public.bookings where id=item and user_id=target and status in ('pending','confirmed') and updated_at=(args->>'updated_at')::timestamptz for update;
  if not found then raise exception 'Booking changed. Refresh first'; end if;
  if op='move' then
   if val is null or val::timestamp < now() at time zone 'Asia/Kolkata' then raise exception 'Choose a future appointment'; end if;
   perform 1 from public.profiles where id=target for update;
   if exists(select 1 from public.bookings x where x.user_id=target and x.id<>item and x.status in ('pending','confirmed') and
   (x.booking_date+x.booking_time,x.booking_date+x.booking_time+make_interval(mins=>x.duration_minutes)) overlaps (val::timestamp,val::timestamp+make_interval(mins=>b.duration_minutes))) then raise exception 'Time overlaps another booking'; end if;
   update public.bookings set booking_date=val::timestamp::date,booking_time=val::timestamp::time,updated_at=now() where id=item;
  elsif op='cancel' then update public.bookings set status='cancelled',updated_at=now() where id=item;
  else update public.bookings set status='confirmed',updated_at=now() where id=item and status='pending'; end if;
 elsif op in ('clear_logs','delete_bookings') then
  ids:=array(select jsonb_array_elements_text(args->'ids')::uuid);
  n:=cardinality(ids);
  if n not between 1 and 100 or val is distinct from 'DELETE '||n then raise exception 'Confirm selected records'; end if;
  if op='clear_logs' then
   delete from public.whatsapp_reminder_jobs where user_id=target and id=any(ids) and status in ('failed','cancelled');
  else
   delete from public.bookings b1 where b1.user_id=target and b1.id=any(ids) and b1.status='cancelled' and b1.advance_paid=0 and not exists(select 1 from public.payments p where p.booking_id=b1.id);
  end if;
  get diagnostics affected=row_count;
  if affected<>n then raise exception 'Selection changed or contains protected records'; end if;
 elsif op='case' and length(val) between 2 and 1000 then
  update public.ops_cases set status='resolved',reply=val where user_id=target and id=item and status='open';
  if not found then raise exception 'Request already closed'; end if;
 elsif op='delete_artist' then
  if target is null or exists(select 1 from public.platform_admins where user_id=target) or exists(select 1 from public.ops_artists where id=target and test)
   or not exists(select 1 from auth.users where id=target and email=val and val<>'')
   or exists(select 1 from public.billing_orders where user_id=target)
   or exists(select 1 from public.subscriptions where user_id=target and cashfree_subscription_id is not null)
   or exists(select 1 from public.bookings where user_id=target)
   or exists(select 1 from public.clients where user_id=target)
   or exists(select 1 from public.payments where user_id=target)
   or exists(select 1 from public.services where user_id=target)
   or exists(select 1 from public.ops_cases where user_id=target)
   then raise exception 'Protected profile or linked data. Only empty accounts can be removed'; end if;
  if to_regclass('storage.objects') is not null then
   execute 'select count(*) from storage.objects where owner_id=$1' into n using target::text;
   if n>0 then raise exception 'Account owns stored files'; end if;
  end if;
  delete from auth.users where id=target and email=val;
  if not found then raise exception 'Account changed'; end if;
  item:=target; target:=null; val:=null;
 elsif op='price' and val ~ '^[0-9]{1,5}$' then
  update public.plans set price_paise=val::int*100 where id=args->>'plan' and id in ('solo_monthly','solo_yearly') and price_paise=(args->>'previous')::int and val::int>0;
  if not found then raise exception 'Refresh and verify the plan price'; end if;
 elsif op='notice' and length(val)<=500 then update public.ops_config set notice=val;
 elsif op='maintenance' then update public.ops_config set maintenance=val::boolean;
 elsif op='support' then update public.ops_config set support=val::boolean;
 elsif op='promos' then update public.ops_config set promos=val::boolean;
 elsif op='coupon' and upper(val) ~ '^[A-Z0-9_-]{4,32}$' then
  insert into public.ops_codes(code,days,cap,expires,issuer) values(upper(val),(args->>'days')::int,(args->>'cap')::int,((args->>'expires')::date+time '23:59:59') at time zone 'Asia/Kolkata',me);
 elsif op='disable' then update public.ops_codes set enabled=false where code=val;
 else raise exception 'Unsupported action or invalid input'; end if;
 insert into public.admin_activity(actor_id,artist_id,action,details) values(me,coalesce(target,me),op,jsonb_build_object('record',item,'count',affected,'value',case when op in ('case','coupon','disable') then null else val end));
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.operator_console(text,jsonb), public.studio_tools(text,text) from public,anon;
grant execute on function public.operator_console(text,jsonb), public.studio_tools(text,text) to authenticated;
