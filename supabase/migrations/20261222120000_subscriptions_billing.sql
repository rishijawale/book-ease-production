-- BookEase plans, 2-day trial, Solo subscriptions and feature enforcement.
-- This migration is additive over the existing production schema (including the
-- WhatsApp reminder/message objects created by the drizzle migrations).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plans (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text,
  price_paise integer NOT NULL DEFAULT 0 CHECK (price_paise >= 0),
  currency text NOT NULL DEFAULT 'INR',
  billing_interval text NOT NULL DEFAULT 'none' CHECK (billing_interval IN ('none', 'month', 'year')),
  interval_count integer NOT NULL DEFAULT 1 CHECK (interval_count > 0),
  duration_days integer CHECK (duration_days IS NULL OR duration_days > 0),
  trial_days integer NOT NULL DEFAULT 0 CHECK (trial_days >= 0),
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  cashfree_plan_name text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.plans (id, name, description, price_paise, billing_interval, interval_count, duration_days, trial_days, features, cashfree_plan_name)
VALUES
  (
    'free',
    'Free',
    'Limited plan for trying BookEase after your trial or subscription ends.',
    0,
    'none',
    1,
    NULL,
    0,
    '{"solo_access":false,"booking_limit":5,"public_booking_page":false,"advance_tracking":false,"whatsapp_reminders":false,"csv_export":false}'::jsonb,
    NULL
  ),
  (
    'trial',
    '2-day free trial',
    'Full Solo access free for 2 days from signup.',
    0,
    'none',
    1,
    NULL,
    2,
    '{"solo_access":true,"booking_limit":null,"public_booking_page":true,"advance_tracking":true,"whatsapp_reminders":true,"csv_export":true}'::jsonb,
    NULL
  ),
  (
    'solo_monthly',
    'Solo Monthly',
    'Unlimited bookings and every Solo feature, billed every 30 days.',
    39900,
    'month',
    1,
    30,
    0,
    '{"solo_access":true,"booking_limit":null,"public_booking_page":true,"advance_tracking":true,"whatsapp_reminders":true,"csv_export":true}'::jsonb,
    'BookEase Solo Monthly'
  ),
  (
    'solo_yearly',
    'Solo Yearly',
    'Unlimited bookings and every Solo feature, billed yearly.',
    399900,
    'year',
    1,
    365,
    0,
    '{"solo_access":true,"booking_limit":null,"public_booking_page":true,"advance_tracking":true,"whatsapp_reminders":true,"csv_export":true}'::jsonb,
    'BookEase Solo Yearly'
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price_paise = EXCLUDED.price_paise,
  currency = EXCLUDED.currency,
  billing_interval = EXCLUDED.billing_interval,
  interval_count = EXCLUDED.interval_count,
  duration_days = EXCLUDED.duration_days,
  trial_days = EXCLUDED.trial_days,
  features = EXCLUDED.features,
  cashfree_plan_name = EXCLUDED.cashfree_plan_name,
  active = true;

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id text REFERENCES public.plans(id),
  status text NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'pending', 'active', 'on_hold', 'cancelled', 'completed', 'expired')),
  trial_started_at timestamptz NOT NULL DEFAULT now(),
  trial_ends_at timestamptz NOT NULL DEFAULT (now() + interval '2 days'),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  charges_applied integer NOT NULL DEFAULT 0 CHECK (charges_applied >= 0),
  cashfree_subscription_id text UNIQUE,
  cashfree_cf_subscription_id text,
  cashfree_session_id text,
  cashfree_subscription_status text,
  next_charge_at timestamptz,
  last_payment_at timestamptz,
  last_payment_id text,
  last_charge_payment_id text,
  last_payment_error text,
  last_payment_failure_at timestamptz,
  cancelled_at timestamptz,
  last_status_event_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_trial_window_valid CHECK (trial_ends_at >= trial_started_at)
);

CREATE TABLE IF NOT EXISTS public.billing_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id text NOT NULL REFERENCES public.plans(id),
  cashfree_subscription_id text NOT NULL UNIQUE,
  cashfree_cf_subscription_id text,
  cashfree_session_id text,
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'active', 'completed', 'failed', 'cancelled', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.billing_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL,
  cashfree_subscription_id text,
  cf_subscription_id text,
  payment_id text,
  cf_payment_id text,
  payload jsonb NOT NULL,
  result jsonb,
  processed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_orders_user_idx ON public.billing_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS billing_events_subscription_idx ON public.billing_events(cashfree_subscription_id, created_at DESC);
CREATE INDEX IF NOT EXISTS billing_events_created_idx ON public.billing_events(created_at DESC);

DROP TRIGGER IF EXISTS subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER subscriptions_updated_at BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
DROP TRIGGER IF EXISTS billing_orders_updated_at ON public.billing_orders;
CREATE TRIGGER billing_orders_updated_at BEFORE UPDATE ON public.billing_orders
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Privileges / RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.plans, public.subscriptions, public.billing_orders, public.billing_events FROM anon, authenticated;
GRANT SELECT ON public.plans TO anon, authenticated;
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT SELECT ON public.billing_orders TO authenticated;
GRANT ALL ON public.plans, public.subscriptions, public.billing_orders, public.billing_events TO service_role;

DROP POLICY IF EXISTS plans_public_read ON public.plans;
CREATE POLICY plans_public_read ON public.plans FOR SELECT USING (true);

DROP POLICY IF EXISTS subscriptions_owner_read ON public.subscriptions;
CREATE POLICY subscriptions_owner_read ON public.subscriptions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS billing_orders_owner_read ON public.billing_orders;
CREATE POLICY billing_orders_owner_read ON public.billing_orders
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- Trial on signup + backfill
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, owner_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', NULL))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.subscriptions (user_id, status, trial_started_at, trial_ends_at)
  VALUES (NEW.id, 'trialing', now(), now() + interval '2 days')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

INSERT INTO public.subscriptions (user_id, status, trial_started_at, trial_ends_at)
SELECT u.id, 'trialing', now(), now() + interval '2 days'
FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Entitlement resolution
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_user_entitlement(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s public.subscriptions%ROWTYPE;
  v_found boolean := false;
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
    ELSIF s.trial_ends_at IS NOT NULL AND s.trial_ends_at > v_now THEN
      v_plan := 'trial';
      v_has_solo := true;
      v_is_trial := true;
    END IF;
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
REVOKE ALL ON FUNCTION public.get_user_entitlement(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_entitlement(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.user_has_solo_access(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE((public.get_user_entitlement(p_user_id)->>'has_solo_access')::boolean, false);
$$;
REVOKE ALL ON FUNCTION public.user_has_solo_access(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_solo_access(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.get_my_entitlements()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  owner_id uuid := auth.uid();
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Sign in to view your plan.'; END IF;
  RETURN public.get_user_entitlement(owner_id);
END; $$;
REVOKE ALL ON FUNCTION public.get_my_entitlements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_entitlements() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_booking_page_status(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  artist_id uuid;
BEGIN
  IF p_slug IS NULL OR length(p_slug) NOT BETWEEN 1 AND 200 THEN
    RETURN jsonb_build_object('available', false, 'reason', 'not_found');
  END IF;
  SELECT id INTO artist_id FROM public.profiles WHERE slug = p_slug AND onboarded;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('available', false, 'reason', 'not_found');
  END IF;
  IF public.user_has_solo_access(artist_id) THEN
    RETURN jsonb_build_object('available', true, 'reason', NULL);
  END IF;
  RETURN jsonb_build_object('available', false, 'reason', 'inactive');
END; $$;
REVOKE ALL ON FUNCTION public.get_public_booking_page_status(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_booking_page_status(text) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enforcement: bookings (free monthly cap + Solo-only advance/WhatsApp flags)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_booking_plan_rules()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_solo boolean;
  v_month_start timestamptz;
  v_used integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Booking ownership cannot be changed.';
  END IF;
  -- Serialize with booking writes and the free-plan monthly count.
  PERFORM 1 FROM public.profiles WHERE id = NEW.user_id FOR UPDATE;
  v_solo := public.user_has_solo_access(NEW.user_id);

  IF NOT v_solo THEN
    IF TG_OP = 'INSERT' THEN
      v_month_start := date_trunc('month', clock_timestamp() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
      SELECT count(*)::int INTO v_used
      FROM public.bookings b
      WHERE b.user_id = NEW.user_id
        AND b.created_at >= v_month_start
        AND b.created_at < v_month_start + interval '1 month';
      IF v_used >= 5 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
          MESSAGE = 'Free plan includes 5 new bookings per calendar month. Upgrade to Solo for unlimited bookings.';
      END IF;
      IF COALESCE(NEW.advance_paid, 0) <> 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
          MESSAGE = 'Advance and balance tracking is available on Solo.';
      END IF;
      IF COALESCE(NEW.whatsapp_reminders_opt_in, false) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
          MESSAGE = 'WhatsApp reminders are available on Solo.';
      END IF;
      IF COALESCE(NEW.whatsapp_messages_opt_in, false) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
          MESSAGE = 'WhatsApp messages are available on Solo.';
      END IF;
    ELSE
      IF NEW.advance_paid IS DISTINCT FROM OLD.advance_paid AND NEW.advance_paid <> 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
          MESSAGE = 'Advance and balance tracking is available on Solo.';
      END IF;
      IF NEW.whatsapp_reminders_opt_in IS DISTINCT FROM OLD.whatsapp_reminders_opt_in AND NEW.whatsapp_reminders_opt_in THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
          MESSAGE = 'WhatsApp reminders are available on Solo.';
      END IF;
      IF NEW.whatsapp_messages_opt_in IS DISTINCT FROM OLD.whatsapp_messages_opt_in AND NEW.whatsapp_messages_opt_in THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
          MESSAGE = 'WhatsApp messages are available on Solo.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.enforce_booking_plan_rules() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_a_enforce_plan_rules ON public.bookings;
CREATE TRIGGER bookings_a_enforce_plan_rules
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_plan_rules();

CREATE OR REPLACE FUNCTION public.enforce_payment_plan_rules()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Allow cascades run by service-role/admin (no end-user JWT).
    IF auth.uid() IS NOT NULL AND NOT public.user_has_solo_access(OLD.user_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001',
        MESSAGE = 'Advance and balance tracking is available on Solo.';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Payment ownership cannot be changed.';
  END IF;
  IF NOT public.user_has_solo_access(NEW.user_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Advance and balance tracking is available on Solo.';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.enforce_payment_plan_rules() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS payments_enforce_plan_rules ON public.payments;
CREATE TRIGGER payments_enforce_plan_rules
  BEFORE INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_payment_plan_rules();

-- ---------------------------------------------------------------------------
-- Enforcement: public booking page (Solo-only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_available_booking_slots(p_slug text, p_service_id uuid, p_date date)
RETURNS TABLE(slot_time text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  artist public.profiles%ROWTYPE;
  duration integer;
  opening timestamp;
  closing timestamp;
  day_key text;
BEGIN
  IF p_slug IS NULL OR length(p_slug) NOT BETWEEN 1 AND 200 THEN RETURN; END IF;
  IF p_date IS NULL OR p_date < (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
    OR p_date > (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + 365 THEN RETURN; END IF;
  SELECT * INTO artist FROM public.profiles WHERE slug = p_slug AND onboarded;
  IF NOT FOUND THEN RETURN; END IF;
  IF NOT public.user_has_solo_access(artist.id) THEN RETURN; END IF;
  SELECT duration_minutes INTO duration FROM public.services WHERE id = p_service_id AND user_id = artist.id AND active;
  IF NOT FOUND OR duration NOT BETWEEN 15 AND 1440 THEN RETURN; END IF;
  day_key := (ARRAY['sun','mon','tue','wed','thu','fri','sat'])[extract(dow FROM p_date)::integer + 1];
  IF NOT day_key = ANY(artist.available_days) THEN RETURN; END IF;
  opening := p_date + (artist.working_hours->>'start')::time;
  closing := p_date + (artist.working_hours->>'end')::time;
  RETURN QUERY SELECT to_char(t.start_at, 'HH24:MI') FROM generate_series(
    opening, closing - make_interval(mins => duration), interval '30 minutes'
  ) AS t(start_at)
  WHERE t.start_at > clock_timestamp() AT TIME ZONE 'Asia/Kolkata'
    AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.user_id = artist.id AND b.status <> 'cancelled' AND b.booking_time IS NOT NULL
      AND b.booking_date + b.booking_time < t.start_at + make_interval(mins => duration)
      AND b.booking_date + b.booking_time + make_interval(mins => b.duration_minutes) > t.start_at)
  ORDER BY t.start_at;
END; $$;
REVOKE ALL ON FUNCTION public.get_available_booking_slots(text, uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_available_booking_slots(text, uuid, date) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_public_booking(
  p_slug text, p_service_id uuid, p_date date, p_time text,
  p_client_name text, p_client_phone text, p_client_email text DEFAULT NULL,
  p_venue text DEFAULT NULL, p_notes text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  artist public.profiles%ROWTYPE;
  svc public.services%ROWTYPE;
  normalized_phone text;
  client uuid;
  booking uuid;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'Booking writes require READ COMMITTED transaction isolation.'; END IF;
  IF p_slug IS NULL OR length(p_slug) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Artist booking page is not available.'; END IF;
  SELECT * INTO artist FROM public.profiles WHERE slug = p_slug AND onboarded FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Artist booking page is not available.'; END IF;
  IF NOT public.user_has_solo_access(artist.id) THEN RAISE EXCEPTION 'This artist is not accepting online bookings right now.'; END IF;
  SELECT * INTO svc FROM public.services WHERE id = p_service_id AND user_id = artist.id AND active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The service is no longer available.'; END IF;
  IF p_time IS NULL OR p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Choose a valid appointment time.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.get_available_booking_slots(p_slug, p_service_id, p_date) WHERE slot_time = p_time) THEN
    RAISE EXCEPTION USING ERRCODE = '23P01', MESSAGE = 'This appointment time is unavailable. Choose another slot.';
  END IF;
  IF p_client_name IS NULL OR length(btrim(p_client_name)) NOT BETWEEN 1 AND 200
    OR length(COALESCE(p_venue, '')) > 1000 OR length(COALESCE(p_notes, '')) > 5000 THEN
    RAISE EXCEPTION 'Enter your name (up to 200 characters); venue is limited to 1000 and notes to 5000.';
  END IF;
  normalized_phone := regexp_replace(COALESCE(p_client_phone, ''), '[[:space:]()+-]', '', 'g');
  IF length(normalized_phone) = 12 AND left(normalized_phone, 2) = '91' THEN normalized_phone := substr(normalized_phone, 3); END IF;
  IF normalized_phone !~ '^[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'Enter a valid Indian mobile number.'; END IF;
  p_client_email := NULLIF(btrim(p_client_email), '');
  IF p_client_email IS NOT NULL AND (length(p_client_email) > 254 OR p_client_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN RAISE EXCEPTION 'Enter a valid email address.'; END IF;
  SELECT id INTO client FROM public.clients WHERE user_id = artist.id AND clients.phone = normalized_phone LIMIT 1;
  IF client IS NULL THEN
    INSERT INTO public.clients(user_id, name, phone, email) VALUES(artist.id, btrim(p_client_name), normalized_phone, p_client_email) RETURNING id INTO client;
  END IF;
  INSERT INTO public.bookings(user_id, client_id, service_id, service_name, duration_minutes,
    client_name, client_phone, client_email, booking_date, booking_time, venue, notes, amount, advance_paid, status, source)
  VALUES(artist.id, client, svc.id, svc.name, svc.duration_minutes, btrim(p_client_name), normalized_phone, p_client_email,
    p_date, p_time::time, NULLIF(btrim(p_venue), ''), NULLIF(btrim(p_notes), ''), svc.price_inr, 0, 'pending', 'online') RETURNING id INTO booking;
  RETURN booking;
END; $$;
REVOKE ALL ON FUNCTION public.create_public_booking(text,uuid,date,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_booking(text,uuid,date,text,text,text,text,text,text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_available_booking_slots_for_services(p_slug text, p_service_ids uuid[], p_date date)
RETURNS TABLE(slot_time text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  artist public.profiles%ROWTYPE;
  duration integer;
  found_count integer;
  opening timestamp;
  closing timestamp;
  day_key text;
BEGIN
  IF p_slug IS NULL OR length(p_slug) NOT BETWEEN 1 AND 200 THEN RETURN; END IF;
  IF p_service_ids IS NULL OR COALESCE(cardinality(p_service_ids), 0) NOT BETWEEN 1 AND 10
    OR array_position(p_service_ids, NULL) IS NOT NULL
    OR (SELECT count(DISTINCT x) FROM unnest(p_service_ids) AS x) <> cardinality(p_service_ids) THEN RETURN; END IF;
  IF p_date IS NULL OR p_date < (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
    OR p_date > (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + 365 THEN RETURN; END IF;
  SELECT * INTO artist FROM public.profiles WHERE slug = p_slug AND onboarded;
  IF NOT FOUND THEN RETURN; END IF;
  IF NOT public.user_has_solo_access(artist.id) THEN RETURN; END IF;
  SELECT count(*)::integer, COALESCE(sum(s.duration_minutes), 0)::integer INTO found_count, duration
    FROM public.services s WHERE s.id = ANY(p_service_ids) AND s.user_id = artist.id AND s.active;
  IF found_count <> cardinality(p_service_ids) OR duration NOT BETWEEN 15 AND 1440 THEN RETURN; END IF;
  day_key := (ARRAY['sun','mon','tue','wed','thu','fri','sat'])[extract(dow FROM p_date)::integer + 1];
  IF NOT day_key = ANY(artist.available_days) THEN RETURN; END IF;
  opening := p_date + (artist.working_hours->>'start')::time;
  closing := p_date + (artist.working_hours->>'end')::time;
  RETURN QUERY SELECT to_char(t.start_at, 'HH24:MI') FROM generate_series(
    opening, closing - make_interval(mins => duration), interval '30 minutes'
  ) AS t(start_at)
  WHERE t.start_at > clock_timestamp() AT TIME ZONE 'Asia/Kolkata'
    AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.user_id = artist.id AND b.status <> 'cancelled' AND b.booking_time IS NOT NULL
      AND b.booking_date + b.booking_time < t.start_at + make_interval(mins => duration)
      AND b.booking_date + b.booking_time + make_interval(mins => b.duration_minutes) > t.start_at)
  ORDER BY t.start_at;
END; $function$;

CREATE OR REPLACE FUNCTION public.create_public_booking_for_services(p_slug text, p_service_ids uuid[], p_date date, p_time text,
  p_client_name text, p_client_phone text, p_client_email text DEFAULT NULL, p_venue text DEFAULT NULL, p_notes text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  artist public.profiles%ROWTYPE;
  normalized_phone text;
  client uuid;
  booking uuid;
  found_count integer;
  total numeric;
  duration integer;
  names text;
  advance numeric;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'Booking writes require READ COMMITTED transaction isolation.'; END IF;
  IF p_slug IS NULL OR length(p_slug) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Artist booking page is not available.'; END IF;
  IF p_service_ids IS NULL OR COALESCE(cardinality(p_service_ids), 0) NOT BETWEEN 1 AND 10
    OR array_position(p_service_ids, NULL) IS NOT NULL
    OR (SELECT count(DISTINCT x) FROM unnest(p_service_ids) AS x) <> cardinality(p_service_ids) THEN
    RAISE EXCEPTION 'Choose between 1 and 10 different services.';
  END IF;
  SELECT * INTO artist FROM public.profiles WHERE slug = p_slug AND onboarded FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Artist booking page is not available.'; END IF;
  IF NOT public.user_has_solo_access(artist.id) THEN RAISE EXCEPTION 'This artist is not accepting online bookings right now.'; END IF;
  PERFORM 1 FROM public.services s WHERE s.id = ANY(p_service_ids) AND s.user_id = artist.id AND s.active FOR SHARE;
  SELECT count(*)::integer, COALESCE(sum(s.price_inr), 0), COALESCE(sum(s.duration_minutes), 0)::integer,
         left(string_agg(s.name, ' + ' ORDER BY picked.ord), 200)
    INTO found_count, total, duration, names
    FROM unnest(p_service_ids) WITH ORDINALITY AS picked(id, ord)
    JOIN public.services s ON s.id = picked.id AND s.user_id = artist.id AND s.active;
  IF found_count <> cardinality(p_service_ids) THEN RAISE EXCEPTION 'A selected service is no longer available.'; END IF;
  IF duration NOT BETWEEN 15 AND 1440 THEN RAISE EXCEPTION 'The selected services are too long to fit in one appointment.'; END IF;
  IF p_time IS NULL OR p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Choose a valid appointment time.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.get_available_booking_slots_for_services(p_slug, p_service_ids, p_date) AS a WHERE a.slot_time = p_time) THEN
    RAISE EXCEPTION USING ERRCODE = '23P01', MESSAGE = 'This appointment time is unavailable. Choose another slot.';
  END IF;
  IF p_client_name IS NULL OR length(btrim(p_client_name)) NOT BETWEEN 1 AND 200
    OR length(COALESCE(p_venue, '')) > 1000 OR length(COALESCE(p_notes, '')) > 5000 THEN
    RAISE EXCEPTION 'Enter your name (up to 200 characters); venue is limited to 1000 and notes to 5000.';
  END IF;
  normalized_phone := regexp_replace(COALESCE(p_client_phone, ''), '[[:space:]()+-]', '', 'g');
  IF length(normalized_phone) = 12 AND left(normalized_phone, 2) = '91' THEN normalized_phone := substr(normalized_phone, 3); END IF;
  IF normalized_phone !~ '^[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'Enter a valid Indian mobile number.'; END IF;
  p_client_email := NULLIF(btrim(p_client_email), '');
  IF p_client_email IS NOT NULL AND (length(p_client_email) > 254 OR p_client_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN RAISE EXCEPTION 'Enter a valid email address.'; END IF;
  SELECT c.id INTO client FROM public.clients c WHERE c.user_id = artist.id AND c.phone = normalized_phone LIMIT 1;
  IF client IS NULL THEN
    INSERT INTO public.clients(user_id, name, phone, email) VALUES(artist.id, btrim(p_client_name), normalized_phone, p_client_email) RETURNING id INTO client;
  END IF;
  INSERT INTO public.bookings(user_id, client_id, service_id, service_name, duration_minutes,
    client_name, client_phone, client_email, booking_date, booking_time, venue, notes, amount, advance_paid, status, source)
  VALUES(artist.id, client, p_service_ids[1], names, duration, btrim(p_client_name), normalized_phone, p_client_email,
    p_date, p_time::time, NULLIF(btrim(p_venue), ''), NULLIF(btrim(p_notes), ''), total, 0, 'pending', 'online') RETURNING id INTO booking;
  INSERT INTO public.booking_services(booking_id, user_id, service_id, service_name, price_inr, duration_minutes, position)
  SELECT booking, artist.id, s.id, s.name, s.price_inr, s.duration_minutes, (picked.ord - 1)::smallint
    FROM unnest(p_service_ids) WITH ORDINALITY AS picked(id, ord)
    JOIN public.services s ON s.id = picked.id AND s.user_id = artist.id;
  advance := round(total * 0.5, 2);
  RETURN jsonb_build_object(
    'booking_id', booking,
    'services', (SELECT jsonb_agg(jsonb_build_object('name', bs.service_name, 'price', bs.price_inr) ORDER BY bs.position)
                 FROM public.booking_services bs WHERE bs.booking_id = booking),
    'total', total,
    'advance_due', advance,
    'balance_after_advance', total - advance);
END; $function$;
REVOKE ALL ON FUNCTION public.get_available_booking_slots_for_services(text, uuid[], date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_public_booking_for_services(text, uuid[], date, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_available_booking_slots_for_services(text, uuid[], date) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_public_booking_for_services(text, uuid[], date, text, text, text, text, text, text) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enforcement: WhatsApp reminders / messages (Solo-only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_whatsapp_reminders(p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE owner_id uuid:=auth.uid(); booking uuid;
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Sign in to change reminder preferences.'; END IF;
  IF p_enabled IS NULL THEN RAISE EXCEPTION 'Choose enabled or disabled.'; END IF;
  IF p_enabled AND NOT public.user_has_solo_access(owner_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'WhatsApp reminders are available on Solo.';
  END IF;
  INSERT INTO public.whatsapp_reminder_settings(user_id,enabled) VALUES(owner_id,p_enabled)
    ON CONFLICT(user_id) DO UPDATE SET enabled=EXCLUDED.enabled,updated_at=clock_timestamp();
  FOR booking IN SELECT id FROM public.bookings WHERE user_id=owner_id LOOP
    PERFORM public.sync_booking_whatsapp_reminders(booking);
  END LOOP;
END; $$;
REVOKE ALL ON FUNCTION public.set_whatsapp_reminders(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_whatsapp_reminders(boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.sync_booking_whatsapp_reminders(p_booking_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE b public.bookings%ROWTYPE; appointment timestamptz; recipient text;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id=p_booking_id;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.whatsapp_reminder_jobs SET status='cancelled', claim_token=NULL, lease_until=NULL, updated_at=clock_timestamp()
    WHERE booking_id=b.id AND status IN ('pending','claimed');
  IF b.status<>'confirmed' OR NOT b.whatsapp_reminders_opt_in OR b.whatsapp_opt_in_at IS NULL OR b.booking_time IS NULL
    OR NOT EXISTS(SELECT 1 FROM public.whatsapp_reminder_settings WHERE user_id=b.user_id AND enabled)
    OR NOT public.user_has_solo_access(b.user_id) THEN RETURN; END IF;
  recipient:=regexp_replace(COALESCE(b.client_phone,''),'[^0-9]','','g');
  IF length(recipient)=10 THEN recipient:='91'||recipient; END IF;
  IF recipient !~ '^91[6-9][0-9]{9}$' OR EXISTS(SELECT 1 FROM public.whatsapp_suppressions WHERE phone=recipient) THEN RETURN; END IF;
  appointment:=(b.booking_date+b.booking_time) AT TIME ZONE 'Asia/Kolkata';
  INSERT INTO public.whatsapp_reminder_jobs(user_id,booking_id,appointment_at,offset_hours,due_at,booking_revision)
    SELECT b.user_id,b.id,appointment,h,appointment-make_interval(hours=>h),b.whatsapp_revision
    FROM unnest(ARRAY[24,2]) h WHERE appointment-make_interval(hours=>h)>clock_timestamp()
    ON CONFLICT(booking_id,appointment_at,offset_hours) DO UPDATE SET
      status='pending', due_at=EXCLUDED.due_at, booking_revision=EXCLUDED.booking_revision, claim_token=NULL, lease_until=NULL,
      next_attempt_at=clock_timestamp(), updated_at=clock_timestamp()
      WHERE whatsapp_reminder_jobs.status IN ('pending','claimed','cancelled');
END; $$;
REVOKE ALL ON FUNCTION public.sync_booking_whatsapp_reminders(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prepare_whatsapp_reminder(p_id uuid,p_token uuid)
RETURNS TABLE(job_id uuid,phone text,client_name text,business_name text,service_name text,appointment_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE job public.whatsapp_reminder_jobs%ROWTYPE; b public.bookings%ROWTYPE; recipient text;
BEGIN
  SELECT * INTO job FROM public.whatsapp_reminder_jobs WHERE id=p_id AND claim_token=p_token AND status='claimed' AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO b FROM public.bookings WHERE id=job.booking_id;
  recipient:=regexp_replace(COALESCE(b.client_phone,''),'[^0-9]','','g');
  IF length(recipient)=10 THEN recipient:='91'||recipient; END IF;
  IF b.status<>'confirmed' OR NOT b.whatsapp_reminders_opt_in OR b.whatsapp_opt_in_at IS NULL
    OR b.whatsapp_revision<>job.booking_revision OR recipient !~ '^91[6-9][0-9]{9}$'
    OR job.appointment_at<=clock_timestamp() OR job.due_at<clock_timestamp()-interval '30 minutes'
    OR NOT EXISTS(SELECT 1 FROM public.whatsapp_reminder_settings WHERE user_id=b.user_id AND enabled)
    OR NOT public.user_has_solo_access(b.user_id)
    OR EXISTS(SELECT 1 FROM public.whatsapp_suppressions WHERE whatsapp_suppressions.phone=recipient) THEN
    UPDATE public.whatsapp_reminder_jobs SET status='cancelled',error_code='no_longer_eligible',updated_at=clock_timestamp() WHERE id=p_id; RETURN;
  END IF;
  UPDATE public.whatsapp_reminder_jobs SET status='sending',attempts=attempts+1,recipient_phone=recipient,lease_until=clock_timestamp()+interval '5 minutes',updated_at=clock_timestamp() WHERE id=p_id;
  RETURN QUERY SELECT job.id,recipient,b.client_name,COALESCE(p.business_name,'Your artist'),b.service_name,job.appointment_at FROM public.profiles p WHERE p.id=b.user_id;
END; $$;
REVOKE ALL ON FUNCTION public.prepare_whatsapp_reminder(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_whatsapp_reminder(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.prepare_booking_whatsapp_message(p_booking_id uuid,p_kind text,p_request_key uuid)
RETURNS TABLE(request_id uuid,send_token uuid,should_send boolean,send_status text,phone text,client_name text,business_name text,service_name text,appointment_date text,appointment_time text,amount numeric,advance_paid numeric,upi_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE b public.bookings%ROWTYPE; owner_id uuid:=auth.uid(); recipient text; existing public.whatsapp_message_requests%ROWTYPE;
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Sign in to send WhatsApp messages.'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('confirm','reminder','payment','thanks') OR p_request_key IS NULL THEN RAISE EXCEPTION 'Choose a valid message action.'; END IF;
  IF NOT public.user_has_solo_access(owner_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'WhatsApp messages are available on Solo.';
  END IF;
  SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND user_id=owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found or access denied.'; END IF;
  UPDATE public.whatsapp_message_requests SET status='unknown',error_code='request_interrupted',updated_at=clock_timestamp()
    WHERE booking_id=b.id AND status='sending' AND created_at<clock_timestamp()-interval '2 minutes';
  SELECT * INTO existing FROM public.whatsapp_message_requests WHERE user_id=owner_id AND request_key=p_request_key;
  IF FOUND THEN
    IF existing.booking_id<>p_booking_id OR existing.kind<>p_kind THEN RAISE EXCEPTION 'This message request key has already been used.'; END IF;
    RETURN QUERY SELECT existing.id,existing.send_token,false,existing.status,NULL::text,NULL::text,NULL::text,NULL::text,NULL::text,NULL::text,NULL::numeric,NULL::numeric,NULL::text;
    RETURN;
  END IF;
  IF b.status='cancelled' THEN RAISE EXCEPTION 'Messages cannot be sent for a cancelled booking.'; END IF;
  IF p_kind IN ('confirm','reminder') AND b.status<>'confirmed' THEN RAISE EXCEPTION 'Confirm this booking before sending this message.'; END IF;
  IF p_kind='thanks' AND b.status<>'completed' THEN RAISE EXCEPTION 'Complete the booking before sending a thank-you message.'; END IF;
  IF p_kind='payment' AND (b.status NOT IN ('confirmed','completed') OR b.amount<=b.advance_paid) THEN RAISE EXCEPTION 'This booking has no outstanding payment to remind the customer about.'; END IF;
  IF p_kind IN ('confirm','reminder') AND (b.booking_time IS NULL OR (b.booking_date+b.booking_time) AT TIME ZONE 'Asia/Kolkata'<=clock_timestamp()) THEN RAISE EXCEPTION 'The appointment time has already passed.'; END IF;
  IF p_kind='reminder' THEN
    IF NOT b.whatsapp_reminders_opt_in OR b.whatsapp_opt_in_at IS NULL THEN RAISE EXCEPTION 'Record the customer permission for WhatsApp reminders first.'; END IF;
  ELSIF NOT b.whatsapp_messages_opt_in OR b.whatsapp_message_opt_in_at IS NULL THEN
    RAISE EXCEPTION 'Record the customer permission for WhatsApp booking and payment messages first.';
  END IF;
  recipient:=regexp_replace(COALESCE(b.client_phone,''),'[^0-9]','','g');
  IF length(recipient)=10 THEN recipient:='91'||recipient; END IF;
  IF recipient !~ '^91[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'Enter a valid customer WhatsApp number.'; END IF;
  IF EXISTS(SELECT 1 FROM public.whatsapp_suppressions WHERE whatsapp_suppressions.phone=recipient) THEN RAISE EXCEPTION 'This customer has opted out of WhatsApp messages.'; END IF;
  SELECT * INTO existing FROM public.whatsapp_message_requests m WHERE m.booking_id=b.id AND m.kind=p_kind AND m.recipient_phone=recipient
    AND (m.status IN ('sending','unknown') OR m.created_at>clock_timestamp()-interval '1 minute') ORDER BY m.created_at DESC LIMIT 1;
  IF FOUND THEN
    RETURN QUERY SELECT existing.id,existing.send_token,false,existing.status,NULL::text,NULL::text,NULL::text,NULL::text,NULL::text,NULL::text,NULL::numeric,NULL::numeric,NULL::text; RETURN;
  END IF;
  INSERT INTO public.whatsapp_message_requests(user_id,booking_id,request_key,kind,recipient_phone) VALUES(owner_id,b.id,p_request_key,p_kind,recipient) RETURNING * INTO existing;
  RETURN QUERY SELECT existing.id,existing.send_token,true,existing.status,recipient,b.client_name,COALESCE(p.business_name,'Your artist'),b.service_name,b.booking_date::text,COALESCE(to_char(b.booking_time,'HH24:MI'),''),b.amount,b.advance_paid,COALESCE(p.upi_id,'') FROM public.profiles p WHERE p.id=b.user_id;
END; $$;
REVOKE ALL ON FUNCTION public.prepare_booking_whatsapp_message(uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prepare_booking_whatsapp_message(uuid,text,uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Billing service RPCs (called by Edge Functions with the service key)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.billing_plan_duration(p_plan_id text)
RETURNS interval
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT make_interval(days => COALESCE(
    (SELECT p.duration_days FROM public.plans p WHERE p.id = p_plan_id),
    CASE WHEN p_plan_id = 'solo_yearly' THEN 365 ELSE 30 END
  ));
$$;
REVOKE ALL ON FUNCTION public.billing_plan_duration(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_plan_duration(text) TO service_role;

CREATE OR REPLACE FUNCTION public.billing_record_checkout(
  p_user_id uuid,
  p_plan_id text,
  p_cashfree_subscription_id text,
  p_cf_subscription_id text,
  p_session_id text,
  p_amount_paise integer
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s public.subscriptions%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_cashfree_subscription_id IS NULL OR p_plan_id NOT IN ('solo_monthly', 'solo_yearly') THEN
    RAISE EXCEPTION 'Invalid billing checkout.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plans WHERE id = p_plan_id AND active AND price_paise = p_amount_paise) THEN
    RAISE EXCEPTION 'Invalid plan or amount.';
  END IF;
  INSERT INTO public.subscriptions (user_id, status, trial_started_at, trial_ends_at)
  VALUES (p_user_id, 'trialing', now(), now() + interval '2 days')
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO s FROM public.subscriptions WHERE user_id = p_user_id FOR UPDATE;
  IF s.current_period_end IS NOT NULL AND s.current_period_end > now()
     AND (s.charges_applied >= 1 OR s.status = 'active') THEN
    RAISE EXCEPTION 'An active subscription already exists for this account.';
  END IF;

  UPDATE public.billing_orders
  SET status = 'failed', updated_at = now()
  WHERE user_id = p_user_id AND status = 'created';

  INSERT INTO public.billing_orders (user_id, plan_id, cashfree_subscription_id, cashfree_cf_subscription_id, cashfree_session_id, amount_paise, status)
  VALUES (p_user_id, p_plan_id, p_cashfree_subscription_id, p_cf_subscription_id, p_session_id, p_amount_paise, 'created');

  UPDATE public.subscriptions SET
    plan_id = p_plan_id,
    status = 'pending',
    current_period_start = NULL,
    current_period_end = NULL,
    cancel_at_period_end = false,
    charges_applied = 0,
    cashfree_subscription_id = p_cashfree_subscription_id,
    cashfree_cf_subscription_id = p_cf_subscription_id,
    cashfree_session_id = p_session_id,
    cashfree_subscription_status = 'INITIALIZED',
    next_charge_at = NULL,
    last_charge_payment_id = NULL,
    last_payment_error = NULL,
    last_payment_failure_at = NULL,
    cancelled_at = NULL,
    activated_at = NULL,
    last_status_event_at = NULL
  WHERE id = s.id;

  RETURN jsonb_build_object(
    'subscription_id', p_cashfree_subscription_id,
    'plan_id', p_plan_id,
    'status', 'pending'
  );
END; $$;
REVOKE ALL ON FUNCTION public.billing_record_checkout(uuid, text, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_record_checkout(uuid, text, text, text, text, integer) TO service_role;

-- Internal: activate the current checkout (first mandate authorisation / ACTIVE).
CREATE OR REPLACE FUNCTION public.billing_activate_internal(
  p_cashfree_subscription_id text,
  p_cf_subscription_id text,
  p_next_schedule_date timestamptz,
  p_event_time timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s public.subscriptions%ROWTYPE;
  p public.plans%ROWTYPE;
  v_now timestamptz := COALESCE(p_event_time, now());
  v_base timestamptz;
  v_interval interval;
BEGIN
  SELECT * INTO s FROM public.subscriptions WHERE cashfree_subscription_id = p_cashfree_subscription_id FOR UPDATE;
  IF NOT FOUND AND p_cf_subscription_id IS NOT NULL THEN
    SELECT * INTO s FROM public.subscriptions WHERE cashfree_cf_subscription_id = p_cf_subscription_id FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('matched', false);
  END IF;
  IF s.last_status_event_at IS NOT NULL AND v_now < s.last_status_event_at THEN
    RETURN jsonb_build_object('matched', true, 'stale', true);
  END IF;

  IF s.activated_at IS NOT NULL THEN
    IF s.status = 'on_hold' THEN
      UPDATE public.subscriptions SET
        status = 'active',
        cashfree_subscription_status = 'ACTIVE',
        cashfree_cf_subscription_id = COALESCE(p_cf_subscription_id, cashfree_cf_subscription_id),
        next_charge_at = GREATEST(next_charge_at, p_next_schedule_date),
        last_status_event_at = GREATEST(COALESCE(last_status_event_at, '-infinity'::timestamptz), v_now),
        last_payment_error = NULL
      WHERE id = s.id;
      UPDATE public.billing_orders SET status = 'active', cashfree_cf_subscription_id = COALESCE(p_cf_subscription_id, cashfree_cf_subscription_id)
        WHERE cashfree_subscription_id = s.cashfree_subscription_id AND status <> 'cancelled';
      RETURN jsonb_build_object('matched', true, 'reactivated', true);
    END IF;
    UPDATE public.subscriptions SET
      cashfree_cf_subscription_id = COALESCE(p_cf_subscription_id, cashfree_cf_subscription_id),
      cashfree_subscription_status = CASE WHEN status = 'active' THEN 'ACTIVE' ELSE cashfree_subscription_status END,
      next_charge_at = CASE WHEN status = 'active' THEN GREATEST(next_charge_at, p_next_schedule_date) ELSE next_charge_at END,
      last_status_event_at = GREATEST(COALESCE(last_status_event_at, '-infinity'::timestamptz), v_now)
    WHERE id = s.id;
    RETURN jsonb_build_object('matched', true, 'already_active', true);
  END IF;

  SELECT * INTO p FROM public.plans WHERE id = s.plan_id;
  IF NOT FOUND OR p.billing_interval = 'none' OR NOT p.active THEN
    RETURN jsonb_build_object('matched', true, 'error', 'invalid_plan');
  END IF;
  v_interval := public.billing_plan_duration(p.id);
  v_base := GREATEST(v_now, COALESCE(s.trial_ends_at, v_now), COALESCE(s.current_period_end, v_now));

  UPDATE public.subscriptions SET
    status = 'active',
    activated_at = v_now,
    current_period_start = v_base,
    current_period_end = v_base + v_interval,
    charges_applied = 0,
    cancel_at_period_end = false,
    cancelled_at = NULL,
    cashfree_cf_subscription_id = COALESCE(p_cf_subscription_id, cashfree_cf_subscription_id),
    cashfree_subscription_status = 'ACTIVE',
    next_charge_at = COALESCE(p_next_schedule_date, v_base + v_interval),
    last_status_event_at = GREATEST(COALESCE(last_status_event_at, '-infinity'::timestamptz), v_now),
    last_payment_error = NULL
  WHERE id = s.id;

  UPDATE public.billing_orders SET
    status = 'active',
    cashfree_cf_subscription_id = COALESCE(p_cf_subscription_id, cashfree_cf_subscription_id)
  WHERE cashfree_subscription_id = s.cashfree_subscription_id AND status = 'created';

  RETURN jsonb_build_object(
    'matched', true,
    'activated', true,
    'plan_id', p.id,
    'period_start', v_base,
    'period_end', v_base + v_interval
  );
END; $$;
REVOKE ALL ON FUNCTION public.billing_activate_internal(text, text, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_activate_internal(text, text, timestamptz, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.billing_apply_payment_success(
  p_cashfree_subscription_id text,
  p_payment_id text,
  p_payment_type text,
  p_payment_amount_paise integer,
  p_payment_schedule_date timestamptz,
  p_next_schedule_date timestamptz,
  p_event_time timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s public.subscriptions%ROWTYPE;
  p public.plans%ROWTYPE;
  v_now timestamptz := COALESCE(p_event_time, now());
  v_type text := UPPER(COALESCE(p_payment_type, 'CHARGE'));
  v_interval interval;
  v_new_end timestamptz;
  v_base timestamptz;
  v_new_charges integer;
  v_start timestamptz;
  v_next timestamptz;
BEGIN
  IF p_cashfree_subscription_id IS NULL THEN
    RETURN jsonb_build_object('matched', false);
  END IF;
  IF v_type = 'AUTH' THEN
    RETURN public.billing_activate_internal(p_cashfree_subscription_id, NULL, p_next_schedule_date, v_now);
  END IF;

  SELECT * INTO s FROM public.subscriptions WHERE cashfree_subscription_id = p_cashfree_subscription_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('matched', false);
  END IF;
  IF p_payment_id IS NOT NULL AND s.last_charge_payment_id = p_payment_id THEN
    RETURN jsonb_build_object('matched', true, 'duplicate', true);
  END IF;

  IF s.activated_at IS NULL OR s.current_period_end IS NULL THEN
    PERFORM public.billing_activate_internal(p_cashfree_subscription_id, s.cashfree_cf_subscription_id, p_next_schedule_date, v_now);
    SELECT * INTO s FROM public.subscriptions WHERE id = s.id FOR UPDATE;
  END IF;

  SELECT * INTO p FROM public.plans WHERE id = s.plan_id;
  IF NOT FOUND OR p.billing_interval = 'none' THEN
    RETURN jsonb_build_object('matched', true, 'error', 'invalid_plan');
  END IF;
  v_interval := public.billing_plan_duration(p.id);

  IF s.charges_applied = 0 THEN
    -- The first periodic debit pays for the period that started at authorisation.
    v_new_end := COALESCE(s.current_period_end, v_now + v_interval);
    IF p_next_schedule_date IS NOT NULL AND p_next_schedule_date > v_new_end THEN
      v_new_end := p_next_schedule_date;
    END IF;
    v_new_charges := 1;
    v_start := COALESCE(s.current_period_start, s.activated_at, v_now);
  ELSE
    v_base := GREATEST(COALESCE(s.current_period_end, v_now), v_now);
    v_new_end := CASE
      WHEN p_next_schedule_date IS NOT NULL AND p_next_schedule_date > v_base THEN p_next_schedule_date
      ELSE v_base + v_interval
    END;
    v_new_charges := s.charges_applied + 1;
    v_start := v_base;
  END IF;
  v_next := CASE WHEN p_next_schedule_date IS NOT NULL AND p_next_schedule_date > v_now THEN p_next_schedule_date ELSE v_new_end END;

  UPDATE public.subscriptions SET
    status = 'active',
    current_period_start = v_start,
    current_period_end = v_new_end,
    charges_applied = v_new_charges,
    last_charge_payment_id = COALESCE(p_payment_id, last_charge_payment_id),
    last_payment_id = COALESCE(p_payment_id, last_payment_id),
    last_payment_at = v_now,
    last_payment_error = NULL,
    cashfree_subscription_status = 'ACTIVE',
    next_charge_at = v_next,
    last_status_event_at = GREATEST(COALESCE(last_status_event_at, '-infinity'::timestamptz), v_now)
  WHERE id = s.id;

  UPDATE public.billing_orders SET status = 'active'
  WHERE cashfree_subscription_id = p_cashfree_subscription_id AND status IN ('created', 'active');

  RETURN jsonb_build_object(
    'matched', true,
    'applied', true,
    'charges_applied', v_new_charges,
    'period_start', v_start,
    'period_end', v_new_end
  );
END; $$;
REVOKE ALL ON FUNCTION public.billing_apply_payment_success(text, text, text, integer, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_apply_payment_success(text, text, text, integer, timestamptz, timestamptz, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.billing_apply_payment_failure(
  p_cashfree_subscription_id text,
  p_cf_subscription_id text,
  p_payment_id text,
  p_payment_type text,
  p_failure_reason text,
  p_event_time timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s public.subscriptions%ROWTYPE;
  v_now timestamptz := COALESCE(p_event_time, now());
  v_type text := UPPER(COALESCE(p_payment_type, 'CHARGE'));
  v_reason text := LEFT(COALESCE(NULLIF(btrim(p_failure_reason), ''), 'Payment could not be collected'), 300);
BEGIN
  SELECT * INTO s FROM public.subscriptions WHERE cashfree_subscription_id = p_cashfree_subscription_id FOR UPDATE;
  IF NOT FOUND AND p_cf_subscription_id IS NOT NULL THEN
    SELECT * INTO s FROM public.subscriptions WHERE cashfree_cf_subscription_id = p_cf_subscription_id FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('matched', false);
  END IF;
  IF s.last_status_event_at IS NOT NULL AND v_now < s.last_status_event_at THEN
    RETURN jsonb_build_object('matched', true, 'stale', true);
  END IF;

  UPDATE public.subscriptions SET
    last_payment_error = v_reason,
    last_payment_failure_at = v_now,
    status = CASE WHEN v_type = 'CHARGE' AND status IN ('active', 'pending', 'trialing', 'on_hold') THEN 'on_hold' ELSE status END,
    cashfree_cf_subscription_id = COALESCE(p_cf_subscription_id, cashfree_cf_subscription_id),
    last_status_event_at = GREATEST(COALESCE(last_status_event_at, '-infinity'::timestamptz), v_now)
  WHERE id = s.id;

  RETURN jsonb_build_object('matched', true, 'recorded', true);
END; $$;
REVOKE ALL ON FUNCTION public.billing_apply_payment_failure(text, text, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_apply_payment_failure(text, text, text, text, text, timestamptz) TO service_role;

DROP FUNCTION IF EXISTS public.billing_update_subscription_status(text, text, text, timestamptz, timestamptz);
CREATE OR REPLACE FUNCTION public.billing_update_subscription_status(
  p_cashfree_subscription_id text,
  p_cf_subscription_id text,
  p_status text,
  p_next_schedule_date timestamptz,
  p_event_time timestamptz,
  p_from_sync boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s public.subscriptions%ROWTYPE;
  v_now timestamptz := COALESCE(p_event_time, now());
  v_status text := UPPER(COALESCE(p_status, ''));
  v_local text;
  v_cancel_flag boolean;
  v_cancelled_at timestamptz;
  v_next timestamptz;
  v_order_status text;
BEGIN
  IF v_status = 'ACTIVE' THEN
    RETURN public.billing_activate_internal(p_cashfree_subscription_id, p_cf_subscription_id, p_next_schedule_date, v_now);
  END IF;

  SELECT * INTO s FROM public.subscriptions WHERE cashfree_subscription_id = p_cashfree_subscription_id FOR UPDATE;
  IF NOT FOUND AND p_cf_subscription_id IS NOT NULL THEN
    SELECT * INTO s FROM public.subscriptions WHERE cashfree_cf_subscription_id = p_cf_subscription_id FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('matched', false);
  END IF;
  IF NOT p_from_sync AND s.last_status_event_at IS NOT NULL AND v_now < s.last_status_event_at THEN
    RETURN jsonb_build_object('matched', true, 'stale', true);
  END IF;

  v_local := s.status;
  v_cancel_flag := s.cancel_at_period_end;
  v_cancelled_at := s.cancelled_at;
  v_next := s.next_charge_at;
  v_order_status := NULL;

  CASE v_status
    WHEN 'INITIALIZED', 'BANK_APPROVAL_PENDING' THEN
      -- Never reopen a checkout that the user already cancelled locally.
      IF s.activated_at IS NULL AND NOT (v_local = 'cancelled' AND v_cancel_flag) THEN
        v_local := 'pending';
      END IF;
    WHEN 'ON_HOLD', 'PAUSED', 'CUSTOMER_PAUSED' THEN
      v_local := 'on_hold';
      IF p_next_schedule_date IS NOT NULL THEN v_next := p_next_schedule_date; END IF;
    WHEN 'CANCELLED', 'CUSTOMER_CANCELLED' THEN
      v_local := 'cancelled';
      v_cancel_flag := true;
      v_cancelled_at := COALESCE(s.cancelled_at, v_now);
      v_next := NULL;
      v_order_status := 'cancelled';
    WHEN 'COMPLETED' THEN
      v_local := 'completed';
      v_next := NULL;
      v_order_status := 'completed';
    WHEN 'EXPIRED', 'LINK_EXPIRED', 'CARD_EXPIRED' THEN
      v_local := 'expired';
      v_next := NULL;
      v_order_status := 'expired';
    ELSE
      v_local := s.status;
  END CASE;

  UPDATE public.subscriptions SET
    status = v_local,
    cancel_at_period_end = v_cancel_flag,
    cancelled_at = v_cancelled_at,
    next_charge_at = v_next,
    cashfree_cf_subscription_id = COALESCE(p_cf_subscription_id, cashfree_cf_subscription_id),
    cashfree_subscription_status = v_status,
    last_payment_error = CASE WHEN v_status IN ('ON_HOLD', 'PAUSED', 'CUSTOMER_PAUSED')
      THEN COALESCE(last_payment_error, 'Payment could not be collected') ELSE last_payment_error END,
    -- A status sync reads the latest state from Cashfree but must not advance the
    -- webhook watermark, otherwise a delayed webhook could be rejected as stale.
    last_status_event_at = CASE WHEN p_from_sync THEN last_status_event_at
      ELSE GREATEST(COALESCE(last_status_event_at, '-infinity'::timestamptz), v_now) END
  WHERE id = s.id;

  IF v_order_status IS NOT NULL AND s.cashfree_subscription_id IS NOT NULL THEN
    UPDATE public.billing_orders SET status = v_order_status
    WHERE cashfree_subscription_id = s.cashfree_subscription_id;
  END IF;

  RETURN jsonb_build_object('matched', true, 'status', v_local);
END; $$;
REVOKE ALL ON FUNCTION public.billing_update_subscription_status(text, text, text, timestamptz, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_update_subscription_status(text, text, text, timestamptz, timestamptz, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.billing_handle_webhook_event(
  p_event_key text,
  p_event_type text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_data jsonb := COALESCE(p_payload->'data', '{}'::jsonb);
  v_sub jsonb := COALESCE(v_data->'subscription_details', '{}'::jsonb);
  v_auth jsonb := COALESCE(v_data->'authorization_details', '{}'::jsonb);
  v_sub_id text := COALESCE(NULLIF(v_data->>'subscription_id', ''), NULLIF(v_sub->>'subscription_id', ''));
  v_cf_sub_id text := COALESCE(NULLIF(v_data->>'cf_subscription_id', ''), NULLIF(v_sub->>'cf_subscription_id', ''));
  v_payment_id text := COALESCE(NULLIF(v_data->>'payment_id', ''), NULLIF(v_auth->>'payment_id', ''));
  v_cf_payment_id text := NULLIF(v_data->>'cf_payment_id', '');
  v_payment_type text := NULLIF(v_data->>'payment_type', '');
  v_payment_status text := UPPER(COALESCE(NULLIF(v_data->>'payment_status', ''), ''));
  v_sub_status text := UPPER(COALESCE(NULLIF(v_sub->>'subscription_status', ''), ''));
  v_auth_status text := UPPER(COALESCE(NULLIF(v_auth->>'authorization_status', ''), ''));
  v_event_time timestamptz := COALESCE(NULLIF(p_payload->>'event_time', '')::timestamptz, now());
  v_next timestamptz := NULLIF(v_sub->>'next_schedule_date', '')::timestamptz;
  v_schedule timestamptz := NULLIF(v_data->>'payment_schedule_date', '')::timestamptz;
  v_amount_paise integer;
  v_event_id uuid;
  v_result jsonb := '{}'::jsonb;
  v_reason text;
BEGIN
  IF p_event_key IS NULL OR p_event_type IS NULL OR p_payload IS NULL THEN
    RAISE EXCEPTION 'Invalid billing event.';
  END IF;

  IF v_data ? 'payment_amount' AND NULLIF(v_data->>'payment_amount', '') IS NOT NULL THEN
    v_amount_paise := ROUND((v_data->>'payment_amount')::numeric * 100)::integer;
  END IF;

  INSERT INTO public.billing_events (event_key, event_type, cashfree_subscription_id, cf_subscription_id, payment_id, cf_payment_id, payload)
  VALUES (p_event_key, p_event_type, v_sub_id, v_cf_sub_id, v_payment_id, v_cf_payment_id, p_payload)
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id INTO v_event_id;
  IF v_event_id IS NULL THEN
    RETURN jsonb_build_object('duplicate', true);
  END IF;

  IF p_event_type = 'SUBSCRIPTION_STATUS_CHANGED' THEN
    IF v_sub_status <> '' THEN
      v_result := public.billing_update_subscription_status(v_sub_id, v_cf_sub_id, v_sub_status, v_next, v_event_time);
    END IF;
  ELSIF p_event_type = 'SUBSCRIPTION_AUTH_STATUS' THEN
    v_reason := COALESCE(NULLIF(v_data->'failure_details'->>'failure_reason', ''), 'Authentication failed');
    IF v_payment_status = 'FAILED' THEN
      v_result := public.billing_apply_payment_failure(v_sub_id, v_cf_sub_id, v_payment_id, COALESCE(v_payment_type, 'AUTH'), v_reason, v_event_time);
    ELSIF v_auth_status IN ('ACTIVE', 'SUCCESS') OR v_payment_status = 'SUCCESS' OR v_sub_status = 'ACTIVE' THEN
      v_result := public.billing_apply_payment_success(v_sub_id, v_payment_id, 'AUTH', v_amount_paise, v_schedule, v_next, v_event_time);
      IF v_sub_status <> '' AND v_sub_status <> 'ACTIVE' THEN
        v_result := public.billing_update_subscription_status(v_sub_id, v_cf_sub_id, v_sub_status, v_next, v_event_time);
      END IF;
    ELSIF v_sub_status <> '' THEN
      v_result := public.billing_update_subscription_status(v_sub_id, v_cf_sub_id, v_sub_status, v_next, v_event_time);
    END IF;
  ELSIF p_event_type = 'SUBSCRIPTION_PAYMENT_SUCCESS' THEN
    v_result := public.billing_apply_payment_success(
      v_sub_id, v_payment_id, COALESCE(v_payment_type, 'CHARGE'), v_amount_paise, v_schedule, v_next, v_event_time
    );
  ELSIF p_event_type IN ('SUBSCRIPTION_PAYMENT_FAILED', 'SUBSCRIPTION_PAYMENT_CANCELLED') THEN
    v_reason := COALESCE(
      NULLIF(v_data->'failure_details'->>'failure_reason', ''),
      CASE WHEN v_payment_status = 'CANCELLED' THEN 'Payment was cancelled' ELSE 'Payment failed' END
    );
    v_result := public.billing_apply_payment_failure(
      v_sub_id, v_cf_sub_id, v_payment_id, COALESCE(v_payment_type, 'CHARGE'), v_reason, v_event_time
    );
  ELSIF p_event_type = 'SUBSCRIPTION_PAYMENT_NOTIFICATION_INITIATED' THEN
    -- The scheduled charge is pending; no entitlement change until success/failure.
    v_result := jsonb_build_object('noted', true);
  ELSE
    v_result := jsonb_build_object('ignored', true);
  END IF;

  UPDATE public.billing_events SET result = v_result, processed_at = now() WHERE id = v_event_id;
  RETURN jsonb_build_object('duplicate', false, 'result', v_result);
END; $$;
REVOKE ALL ON FUNCTION public.billing_handle_webhook_event(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_handle_webhook_event(text, text, jsonb) TO service_role;
