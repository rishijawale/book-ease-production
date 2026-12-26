-- Operator-managed access and notes. Cashfree subscriptions remain untouched.
create table if not exists public.admin_complimentary_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  reason text not null check (length(trim(reason)) between 8 and 500),
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (expires_at > granted_at)
);

create table if not exists public.admin_artist_notes (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  body text not null check (length(trim(body)) between 2 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists admin_artist_notes_artist_idx on public.admin_artist_notes(artist_id, created_at desc);

create table if not exists public.admin_activity (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  artist_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_activity_created_idx on public.admin_activity(created_at desc);

alter table public.admin_complimentary_access enable row level security;
alter table public.admin_artist_notes enable row level security;
alter table public.admin_activity enable row level security;
revoke all on public.admin_complimentary_access, public.admin_artist_notes, public.admin_activity from public, anon, authenticated;
grant select on public.admin_complimentary_access, public.admin_artist_notes, public.admin_activity to service_role;

create or replace function public.admin_manage_artist(
  p_actor uuid, p_artist uuid, p_action text, p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text;
  v_days integer;
  v_value text;
  v_result jsonb := '{}'::jsonb;
begin
  if not exists (select 1 from public.platform_admins where user_id = p_actor) then
    raise exception 'admin_only';
  end if;
  if not exists (select 1 from public.profiles where id = p_artist) then
    raise exception 'artist_not_found';
  end if;
  if p_action = 'grant_solo' then
    v_reason := trim(coalesce(p_payload->>'reason', ''));
    v_days := (p_payload->>'days')::integer;
    if length(v_reason) < 8 or length(v_reason) > 500 or v_days not between 1 and 365 then
      raise exception 'invalid_grant';
    end if;
    if exists (
      select 1 from public.subscriptions
      where user_id = p_artist and status = 'active'
        and plan_id in ('solo_monthly', 'solo_yearly')
        and current_period_end > now()
    ) then
      raise exception 'paid_subscription_active';
    end if;
    insert into public.admin_complimentary_access(user_id, expires_at, reason, granted_by, granted_at, revoked_at)
    values (p_artist, now() + make_interval(days => v_days), v_reason, p_actor, now(), null)
    on conflict (user_id) do update set
      expires_at = excluded.expires_at, reason = excluded.reason,
      granted_by = excluded.granted_by, granted_at = excluded.granted_at, revoked_at = null;
    v_result := jsonb_build_object('days', v_days, 'reason', v_reason);
  elsif p_action = 'revoke_solo' then
    v_reason := trim(coalesce(p_payload->>'reason', ''));
    if length(v_reason) < 8 or length(v_reason) > 500 then
      raise exception 'invalid_reason';
    end if;
    update public.admin_complimentary_access set revoked_at = now()
      where user_id = p_artist and revoked_at is null and expires_at > now();
    if not found then raise exception 'no_active_complimentary_access'; end if;
    v_result := jsonb_build_object('reason', v_reason);
  elsif p_action in ('business_name', 'owner_name', 'city') then
    v_value := trim(coalesce(p_payload->>'value', ''));
    if length(v_value) < 2 or length(v_value) > 120 then
      raise exception 'invalid_profile_value';
    end if;
    if p_action = 'business_name' then
      update public.profiles set business_name = v_value where id = p_artist;
    elsif p_action = 'owner_name' then
      update public.profiles set owner_name = v_value where id = p_artist;
    else
      update public.profiles set city = v_value where id = p_artist;
    end if;
    v_result := jsonb_build_object('value', v_value);
  elsif p_action = 'add_note' then
    v_value := trim(coalesce(p_payload->>'body', ''));
    if length(v_value) < 2 or length(v_value) > 1000 then
      raise exception 'invalid_note';
    end if;
    insert into public.admin_artist_notes(artist_id, author_id, body)
      values (p_artist, p_actor, v_value);
    v_result := jsonb_build_object('body', v_value);
  else
    raise exception 'unsupported_action';
  end if;
  insert into public.admin_activity(actor_id, artist_id, action, details)
    values (p_actor, p_artist, p_action, v_result);
  return jsonb_build_object('ok', true);
end; $$;
revoke all on function public.admin_manage_artist(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin_manage_artist(uuid, uuid, text, jsonb) to service_role;

-- Entitlement resolution is replaced below to include an active complimentary grant.
CREATE OR REPLACE FUNCTION public.get_user_entitlement(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s public.subscriptions%ROWTYPE;
  v_found boolean := false;
  v_complimentary_until timestamptz;
  v_now timestamptz := now();
  v_plan text := 'free';
  v_has_solo boolean := false;
  v_is_trial boolean := false;
  v_features jsonb := '{}'::jsonb;
  v_used integer := 0;
  v_limit integer := 5;
  v_month_start timestamptz;
BEGIN
  SELECT * INTO s FROM public.subscriptions WHERE user_id = p_user_id;
  v_found := FOUND;
  SELECT expires_at INTO v_complimentary_until
  FROM public.admin_complimentary_access
  WHERE user_id = p_user_id AND revoked_at IS NULL AND expires_at > v_now;

  IF v_found THEN
    IF s.plan_id IN ('solo_monthly', 'solo_yearly')
       AND s.current_period_end IS NOT NULL
       AND s.current_period_end > v_now
       AND (
         s.status = 'active'
         OR (s.status IN ('on_hold', 'cancelled', 'completed', 'expired') AND s.charges_applied >= 1)
       ) THEN
      v_plan := 'solo';
      v_has_solo := true;
    ELSIF v_complimentary_until IS NOT NULL THEN
      v_plan := 'solo';
      v_has_solo := true;
    ELSIF s.trial_ends_at IS NOT NULL AND s.trial_ends_at > v_now THEN
      v_plan := 'trial';
      v_has_solo := true;
      v_is_trial := true;
    END IF;
  END IF;

  IF NOT v_found AND v_complimentary_until IS NOT NULL THEN
    v_plan := 'solo';
    v_has_solo := true;
  END IF;

  v_month_start := date_trunc('month', v_now AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
  SELECT count(*)::int INTO v_used
  FROM public.bookings b
  WHERE b.user_id = p_user_id
    AND b.created_at >= v_month_start
    AND b.created_at < v_month_start + interval '1 month';

  IF v_has_solo THEN
    v_limit := NULL;
  END IF;

  SELECT features INTO v_features FROM public.plans WHERE id = CASE WHEN v_has_solo THEN 'trial' ELSE 'free' END;
  v_features := COALESCE(v_features, '{}'::jsonb);

  RETURN jsonb_build_object(
    'plan', v_plan,
    'complimentary_until', v_complimentary_until,
    'is_complimentary', v_complimentary_until IS NOT NULL,
    'tier', v_plan,
    'has_solo_access', v_has_solo,
    'is_trial', v_is_trial,
    'trial_started_at', CASE WHEN v_found THEN s.trial_started_at ELSE NULL END,
    'trial_ends_at', CASE WHEN v_found THEN s.trial_ends_at ELSE NULL END,
    'plan_id', CASE WHEN v_found THEN s.plan_id ELSE NULL END,
    'paid_plan_id', CASE WHEN v_plan = 'solo' AND v_found THEN s.plan_id ELSE NULL END,
    'plan_name', CASE WHEN v_found THEN (SELECT name FROM public.plans WHERE id = s.plan_id) ELSE NULL END,
    'status', CASE WHEN v_found THEN s.status ELSE NULL END,
    'cashfree_subscription_status', CASE WHEN v_found THEN s.cashfree_subscription_status ELSE NULL END,
    'current_period_start', CASE WHEN v_found THEN s.current_period_start ELSE NULL END,
    'current_period_end', CASE WHEN v_found THEN s.current_period_end ELSE NULL END,
    'cancel_at_period_end', CASE WHEN v_found THEN s.cancel_at_period_end ELSE false END,
    'next_charge_at', CASE WHEN v_found THEN s.next_charge_at ELSE NULL END,
    'last_payment_at', CASE WHEN v_found THEN s.last_payment_at ELSE NULL END,
    'last_payment_failure_at', CASE WHEN v_found THEN s.last_payment_failure_at ELSE NULL END,
    'last_payment_error', CASE WHEN v_found THEN s.last_payment_error ELSE NULL END,
    'charges_applied', CASE WHEN v_found THEN s.charges_applied ELSE 0 END,
    'activated_at', CASE WHEN v_found THEN s.activated_at ELSE NULL END,
    'cancelled_at', CASE WHEN v_found THEN s.cancelled_at ELSE NULL END,
    'has_billing_subscription', CASE WHEN v_found AND s.cashfree_subscription_id IS NOT NULL THEN true ELSE false END,
    'is_trial_used', CASE WHEN v_found AND s.trial_ends_at <= v_now THEN true ELSE false END,
    'bookings_used_this_month', v_used,
    'booking_limit', v_limit,
    'bookings_remaining', CASE WHEN v_limit IS NULL THEN NULL ELSE GREATEST(0, v_limit - v_used) END,
    'month_start', v_month_start,
    'features', v_features
  );
END; $$;
revoke all on function public.get_user_entitlement(uuid) from public, anon, authenticated;
grant execute on function public.get_user_entitlement(uuid) to service_role;
