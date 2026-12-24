-- Expand automated & manual WhatsApp messaging to cover:
-- 1. Artist alert on new public booking request (bookease_artist_new_booking_v1)
-- 2. Customer confirmation on booking confirmed (bookease_booking_confirmation_v1)
-- 3. Customer & artist reminders at 24h and 2h before (bookease_appointment_reminder_v1, bookease_artist_reminder_v1)
-- 4. Customer thank-you on booking completed (bookease_appointment_thankyou_v1)
-- 5. Manual customer payment reminder / confirm / reminder / thank-you queue RPC (bookease_payment_reminder_v1, etc.)

-- ---------------------------------------------------------------------------
-- Extend whatsapp_reminder_jobs
-- ---------------------------------------------------------------------------
ALTER TABLE public.whatsapp_reminder_jobs
  ADD COLUMN IF NOT EXISTS recipient_role text NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS event_type text NOT NULL DEFAULT 'reminder';

ALTER TABLE public.whatsapp_reminder_jobs
  DROP CONSTRAINT IF EXISTS whatsapp_reminder_jobs_recipient_role_check;
ALTER TABLE public.whatsapp_reminder_jobs
  ADD CONSTRAINT whatsapp_reminder_jobs_recipient_role_check
  CHECK (recipient_role IN ('customer', 'artist'));

ALTER TABLE public.whatsapp_reminder_jobs
  DROP CONSTRAINT IF EXISTS whatsapp_reminder_jobs_event_type_check;
ALTER TABLE public.whatsapp_reminder_jobs
  ADD CONSTRAINT whatsapp_reminder_jobs_event_type_check
  CHECK (event_type IN ('new_booking', 'confirmation', 'reminder', 'thank_you', 'payment_reminder'));

ALTER TABLE public.whatsapp_reminder_jobs
  DROP CONSTRAINT IF EXISTS whatsapp_reminder_jobs_offset_hours_check;
ALTER TABLE public.whatsapp_reminder_jobs
  ADD CONSTRAINT whatsapp_reminder_jobs_offset_hours_check
  CHECK (offset_hours IN (0, 24, 2));

-- Replace old uniqueness constraint with a partial unique index for automated
-- event/reminder jobs (manual payment reminders can be sent again after cooldown).
ALTER TABLE public.whatsapp_reminder_jobs
  DROP CONSTRAINT IF EXISTS whatsapp_reminder_jobs_booking_id_appointment_at_offset_hou_key;
ALTER TABLE public.whatsapp_reminder_jobs
  DROP CONSTRAINT IF EXISTS whatsapp_reminder_jobs_booking_id_appointment_at_offset_hours_key;

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_jobs_auto_unique_idx
  ON public.whatsapp_reminder_jobs (booking_id, appointment_at, recipient_role, event_type, offset_hours)
  WHERE event_type <> 'payment_reminder';

-- ---------------------------------------------------------------------------
-- Helper: normalize Indian mobile numbers to 91XXXXXXXXXX
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_indian_whatsapp_phone(p_phone text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  digits text;
BEGIN
  digits := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  IF length(digits) = 10 THEN
    digits := '91' || digits;
  END IF;
  IF digits ~ '^91[6-9][0-9]{9}$' THEN
    RETURN digits;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.normalize_indian_whatsapp_phone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.normalize_indian_whatsapp_phone(text) TO service_role;

-- ---------------------------------------------------------------------------
-- Sync automated WhatsApp jobs whenever a booking is inserted or updated
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_booking_whatsapp_reminders(p_booking_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  b public.bookings%ROWTYPE;
  appointment timestamptz;
  customer_phone text;
  artist_phone text;
  artist_enabled boolean;
  has_solo boolean;
  customer_suppressed boolean;
  artist_suppressed boolean;
  customer_reminder_ok boolean;
  customer_message_ok boolean;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN RETURN; END IF;

  -- Cancel stale pending/claimed scheduled reminders when booking details change
  -- (preserve immediate event jobs that are already queued unless the booking is cancelled).
  UPDATE public.whatsapp_reminder_jobs
    SET status = 'cancelled', claim_token = NULL, lease_until = NULL, updated_at = clock_timestamp()
    WHERE booking_id = b.id
      AND status IN ('pending', 'claimed')
      AND (event_type = 'reminder' OR b.status = 'cancelled');

  SELECT EXISTS(
    SELECT 1 FROM public.whatsapp_reminder_settings WHERE user_id = b.user_id AND enabled
  ) INTO artist_enabled;
  IF NOT artist_enabled THEN RETURN; END IF;

  has_solo := public.user_has_solo_access(b.user_id);
  IF NOT has_solo THEN RETURN; END IF;

  IF b.booking_time IS NULL THEN RETURN; END IF;
  appointment := (b.booking_date + b.booking_time) AT TIME ZONE 'Asia/Kolkata';

  customer_phone := public.normalize_indian_whatsapp_phone(b.client_phone);
  SELECT public.normalize_indian_whatsapp_phone(p.phone)
    INTO artist_phone
    FROM public.profiles p
    WHERE p.id = b.user_id;

  customer_suppressed := customer_phone IS NULL OR EXISTS(
    SELECT 1 FROM public.whatsapp_suppressions WHERE phone = customer_phone
  );
  artist_suppressed := artist_phone IS NULL OR EXISTS(
    SELECT 1 FROM public.whatsapp_suppressions WHERE phone = artist_phone
  );

  customer_reminder_ok := b.whatsapp_reminders_opt_in AND b.whatsapp_opt_in_at IS NOT NULL AND NOT customer_suppressed;
  customer_message_ok := (
    (b.whatsapp_messages_opt_in AND b.whatsapp_message_opt_in_at IS NOT NULL)
    OR (b.whatsapp_reminders_opt_in AND b.whatsapp_opt_in_at IS NOT NULL)
  ) AND NOT customer_suppressed;

  -- Confirmed booking: queue customer confirmation + 24h/2h reminders (customer & artist)
  IF b.status = 'confirmed' THEN
    IF customer_message_ok AND appointment > clock_timestamp() THEN
      INSERT INTO public.whatsapp_reminder_jobs(
        user_id, booking_id, appointment_at, offset_hours, due_at, booking_revision,
        recipient_role, event_type
      )
      VALUES (
        b.user_id, b.id, appointment, 0, clock_timestamp(), b.whatsapp_revision,
        'customer', 'confirmation'
      )
      ON CONFLICT (booking_id, appointment_at, recipient_role, event_type, offset_hours)
        WHERE event_type <> 'payment_reminder'
        DO NOTHING;
    END IF;

    IF customer_reminder_ok THEN
      INSERT INTO public.whatsapp_reminder_jobs(
        user_id, booking_id, appointment_at, offset_hours, due_at, booking_revision,
        recipient_role, event_type
      )
      SELECT b.user_id, b.id, appointment, h, appointment - make_interval(hours => h),
             b.whatsapp_revision, 'customer', 'reminder'
      FROM unnest(ARRAY[24, 2]) h
      WHERE appointment - make_interval(hours => h) > clock_timestamp()
      ON CONFLICT (booking_id, appointment_at, recipient_role, event_type, offset_hours)
        WHERE event_type <> 'payment_reminder'
        DO UPDATE SET
          status = 'pending',
          due_at = EXCLUDED.due_at,
          booking_revision = EXCLUDED.booking_revision,
          claim_token = NULL,
          lease_until = NULL,
          next_attempt_at = clock_timestamp(),
          updated_at = clock_timestamp()
        WHERE whatsapp_reminder_jobs.status IN ('pending', 'claimed', 'cancelled');
    END IF;

    IF NOT artist_suppressed THEN
      INSERT INTO public.whatsapp_reminder_jobs(
        user_id, booking_id, appointment_at, offset_hours, due_at, booking_revision,
        recipient_role, event_type
      )
      SELECT b.user_id, b.id, appointment, h, appointment - make_interval(hours => h),
             b.whatsapp_revision, 'artist', 'reminder'
      FROM unnest(ARRAY[24, 2]) h
      WHERE appointment - make_interval(hours => h) > clock_timestamp()
      ON CONFLICT (booking_id, appointment_at, recipient_role, event_type, offset_hours)
        WHERE event_type <> 'payment_reminder'
        DO UPDATE SET
          status = 'pending',
          due_at = EXCLUDED.due_at,
          booking_revision = EXCLUDED.booking_revision,
          claim_token = NULL,
          lease_until = NULL,
          next_attempt_at = clock_timestamp(),
          updated_at = clock_timestamp()
        WHERE whatsapp_reminder_jobs.status IN ('pending', 'claimed', 'cancelled');
    END IF;
  END IF;

  -- Completed booking: queue customer thank-you message
  IF b.status = 'completed' AND customer_message_ok THEN
    INSERT INTO public.whatsapp_reminder_jobs(
      user_id, booking_id, appointment_at, offset_hours, due_at, booking_revision,
      recipient_role, event_type
    )
    VALUES (
      b.user_id, b.id, appointment, 0, clock_timestamp(), b.whatsapp_revision,
      'customer', 'thank_you'
    )
    ON CONFLICT (booking_id, appointment_at, recipient_role, event_type, offset_hours)
      WHERE event_type <> 'payment_reminder'
      DO NOTHING;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_booking_whatsapp_reminders(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public booking RPC: opt into both reminders + booking messages, and alert artist
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_public_booking_for_services_with_reminders(
  p_slug text,
  p_service_ids uuid[],
  p_date date,
  p_time text,
  p_client_name text,
  p_client_phone text,
  p_client_email text DEFAULT NULL,
  p_venue text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_whatsapp_opt_in boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result jsonb;
  v_booking_id uuid;
  b public.bookings%ROWTYPE;
  appointment timestamptz;
  artist_phone text;
  artist_enabled boolean;
BEGIN
  result := public.create_public_booking_for_services(
    p_slug, p_service_ids, p_date, p_time,
    p_client_name, p_client_phone, p_client_email, p_venue, p_notes
  );
  v_booking_id := (result->>'booking_id')::uuid;

  IF COALESCE(p_whatsapp_opt_in, false) THEN
    UPDATE public.bookings
      SET whatsapp_reminders_opt_in = true,
          whatsapp_messages_opt_in = true
      WHERE id = v_booking_id;
  END IF;

  -- Queue immediate artist WhatsApp alert for the new public booking request
  SELECT * INTO b FROM public.bookings WHERE id = v_booking_id;
  IF FOUND AND b.booking_time IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.whatsapp_reminder_settings WHERE user_id = b.user_id AND enabled
    ) INTO artist_enabled;

    SELECT public.normalize_indian_whatsapp_phone(p.phone)
      INTO artist_phone
      FROM public.profiles p
      WHERE p.id = b.user_id;

    IF artist_enabled
      AND public.user_has_solo_access(b.user_id)
      AND artist_phone IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM public.whatsapp_suppressions WHERE phone = artist_phone)
    THEN
      appointment := (b.booking_date + b.booking_time) AT TIME ZONE 'Asia/Kolkata';
      INSERT INTO public.whatsapp_reminder_jobs(
        user_id, booking_id, appointment_at, offset_hours, due_at, booking_revision,
        recipient_role, event_type
      )
      VALUES (
        b.user_id, b.id, appointment, 0, clock_timestamp(), b.whatsapp_revision,
        'artist', 'new_booking'
      )
      ON CONFLICT (booking_id, appointment_at, recipient_role, event_type, offset_hours)
        WHERE event_type <> 'payment_reminder'
        DO NOTHING;
    END IF;
  END IF;

  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.create_public_booking_for_services_with_reminders(text, uuid[], date, text, text, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_booking_for_services_with_reminders(text, uuid[], date, text, text, text, text, text, text, boolean) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Manual send RPC for artists (confirmation / reminder / payment / thank_you)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.queue_manual_whatsapp_message(
  p_booking_id uuid,
  p_kind text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  owner_id uuid := auth.uid();
  b public.bookings%ROWTYPE;
  v_event_type text;
  v_phone text;
  v_appointment timestamptz;
  v_job_id uuid;
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'Sign in to send WhatsApp messages.';
  END IF;
  IF NOT public.user_has_solo_access(owner_id) THEN
    RAISE EXCEPTION 'WhatsApp messages are available on the Solo plan.';
  END IF;

  v_event_type := CASE p_kind
    WHEN 'confirm' THEN 'confirmation'
    WHEN 'reminder' THEN 'reminder'
    WHEN 'payment' THEN 'payment_reminder'
    WHEN 'thanks' THEN 'thank_you'
    ELSE NULL
  END;
  IF v_event_type IS NULL THEN
    RAISE EXCEPTION 'Choose a valid message type.';
  END IF;

  SELECT * INTO b FROM public.bookings WHERE id = p_booking_id AND user_id = owner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found or access denied.';
  END IF;

  IF b.status = 'cancelled' THEN
    RAISE EXCEPTION 'Messages cannot be sent for a cancelled booking.';
  END IF;
  IF v_event_type IN ('confirmation', 'reminder') AND b.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Confirm this booking before sending this message.';
  END IF;
  IF v_event_type = 'thank_you' AND b.status <> 'completed' THEN
    RAISE EXCEPTION 'Mark this booking as completed before sending a thank-you message.';
  END IF;
  IF v_event_type = 'payment_reminder' AND (b.status NOT IN ('confirmed', 'completed') OR b.amount <= b.advance_paid) THEN
    RAISE EXCEPTION 'This booking has no outstanding balance.';
  END IF;

  IF v_event_type = 'reminder' THEN
    IF NOT b.whatsapp_reminders_opt_in OR b.whatsapp_opt_in_at IS NULL THEN
      RAISE EXCEPTION 'Customer has not opted in to WhatsApp reminders.';
    END IF;
  ELSE
    IF NOT (
      (b.whatsapp_messages_opt_in AND b.whatsapp_message_opt_in_at IS NOT NULL)
      OR (b.whatsapp_reminders_opt_in AND b.whatsapp_opt_in_at IS NOT NULL)
    ) THEN
      RAISE EXCEPTION 'Customer has not opted in to WhatsApp updates.';
    END IF;
  END IF;

  v_phone := public.normalize_indian_whatsapp_phone(b.client_phone);
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'Add a valid 10-digit Indian mobile number to this booking first.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.whatsapp_suppressions WHERE phone = v_phone) THEN
    RAISE EXCEPTION 'This customer opted out of WhatsApp messages (STOP).';
  END IF;

  v_appointment := (b.booking_date + COALESCE(b.booking_time, '09:00'::time)) AT TIME ZONE 'Asia/Kolkata';

  -- Prevent accidental double-clicks within 2 minutes
  IF EXISTS(
    SELECT 1 FROM public.whatsapp_reminder_jobs
    WHERE booking_id = b.id
      AND recipient_role = 'customer'
      AND event_type = v_event_type
      AND updated_at > clock_timestamp() - interval '2 minutes'
      AND status IN ('pending', 'claimed', 'sending', 'accepted', 'sent', 'delivered', 'read')
  ) THEN
    RAISE EXCEPTION 'A message of this type was already queued or sent in the last 2 minutes.';
  END IF;

  IF v_event_type = 'payment_reminder' THEN
    INSERT INTO public.whatsapp_reminder_jobs(
      user_id, booking_id, appointment_at, offset_hours, due_at, booking_revision,
      recipient_role, event_type
    )
    VALUES (
      owner_id, b.id, v_appointment, 0, clock_timestamp(), b.whatsapp_revision,
      'customer', 'payment_reminder'
    )
    RETURNING id INTO v_job_id;
  ELSE
    INSERT INTO public.whatsapp_reminder_jobs(
      user_id, booking_id, appointment_at, offset_hours, due_at, booking_revision,
      recipient_role, event_type
    )
    VALUES (
      owner_id, b.id, v_appointment, 0, clock_timestamp(), b.whatsapp_revision,
      'customer', v_event_type
    )
    ON CONFLICT (booking_id, appointment_at, recipient_role, event_type, offset_hours)
      WHERE event_type <> 'payment_reminder'
      DO UPDATE SET
        status = 'pending',
        due_at = clock_timestamp(),
        booking_revision = EXCLUDED.booking_revision,
        claim_token = NULL,
        lease_until = NULL,
        attempts = 0,
        error_code = NULL,
        next_attempt_at = clock_timestamp(),
        updated_at = clock_timestamp()
    RETURNING id INTO v_job_id;
  END IF;

  RETURN v_job_id;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_manual_whatsapp_message(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.queue_manual_whatsapp_message(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Update claim_whatsapp_reminders so immediate events (offset_hours=0)
-- don't get wrongly cancelled as "expired" if appointment is today/past (thank_you/payment)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_whatsapp_reminders(p_limit integer DEFAULT 25)
RETURNS TABLE(job_id uuid, token uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.whatsapp_reminder_jobs
    SET status = 'unknown', error_code = 'worker_interrupted', updated_at = clock_timestamp()
    WHERE status = 'sending' AND lease_until < clock_timestamp();

  UPDATE public.whatsapp_reminder_jobs
    SET status = 'cancelled', error_code = 'expired', updated_at = clock_timestamp()
    WHERE status IN ('pending', 'claimed')
      AND (
        due_at < clock_timestamp() - interval '30 minutes'
        OR (event_type IN ('reminder', 'confirmation') AND appointment_at <= clock_timestamp())
      );

  RETURN QUERY WITH candidates AS (
    SELECT id FROM public.whatsapp_reminder_jobs
    WHERE (status = 'pending' OR (status = 'claimed' AND lease_until < clock_timestamp()))
      AND due_at <= clock_timestamp()
      AND next_attempt_at <= clock_timestamp()
      AND attempts < 3
    ORDER BY due_at
    FOR UPDATE SKIP LOCKED
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
  )
  UPDATE public.whatsapp_reminder_jobs j
    SET status = 'claimed',
        claim_token = gen_random_uuid(),
        lease_until = clock_timestamp() + interval '5 minutes',
        updated_at = clock_timestamp()
    FROM candidates c
    WHERE j.id = c.id
    RETURNING j.id, j.claim_token;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_whatsapp_reminders(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_reminders(integer) TO service_role;

-- ---------------------------------------------------------------------------
-- Update prepare_whatsapp_reminder to support all recipient roles & event types
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.prepare_whatsapp_reminder(uuid, uuid);
CREATE FUNCTION public.prepare_whatsapp_reminder(p_id uuid, p_token uuid)
RETURNS TABLE(
  job_id uuid,
  phone text,
  recipient_role text,
  event_type text,
  client_name text,
  owner_name text,
  business_name text,
  service_name text,
  appointment_at timestamptz,
  amount numeric,
  advance_paid numeric,
  upi_id text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  job public.whatsapp_reminder_jobs%ROWTYPE;
  b public.bookings%ROWTYPE;
  p public.profiles%ROWTYPE;
  recipient text;
  eligible boolean := false;
BEGIN
  SELECT * INTO job
    FROM public.whatsapp_reminder_jobs
    WHERE id = p_id AND claim_token = p_token AND status = 'claimed' AND lease_until > clock_timestamp()
    FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT * INTO b FROM public.bookings WHERE id = job.booking_id;
  SELECT * INTO p FROM public.profiles WHERE id = b.user_id;

  IF b.id IS NULL OR p.id IS NULL
    OR NOT public.user_has_solo_access(b.user_id)
    OR NOT EXISTS(SELECT 1 FROM public.whatsapp_reminder_settings WHERE user_id = b.user_id AND enabled)
    OR job.due_at < clock_timestamp() - interval '30 minutes'
  THEN
    UPDATE public.whatsapp_reminder_jobs SET status = 'cancelled', error_code = 'no_longer_eligible', updated_at = clock_timestamp() WHERE id = p_id;
    RETURN;
  END IF;

  IF job.recipient_role = 'artist' THEN
    recipient := public.normalize_indian_whatsapp_phone(p.phone);
    IF job.event_type = 'new_booking' THEN
      eligible := b.status IN ('pending', 'confirmed');
    ELSIF job.event_type = 'reminder' THEN
      eligible := b.status = 'confirmed' AND b.whatsapp_revision = job.booking_revision AND job.appointment_at > clock_timestamp();
    END IF;
  ELSE
    recipient := public.normalize_indian_whatsapp_phone(b.client_phone);
    IF job.event_type = 'reminder' THEN
      eligible := b.status = 'confirmed'
        AND b.whatsapp_reminders_opt_in AND b.whatsapp_opt_in_at IS NOT NULL
        AND b.whatsapp_revision = job.booking_revision
        AND job.appointment_at > clock_timestamp();
    ELSIF job.event_type = 'confirmation' THEN
      eligible := b.status = 'confirmed'
        AND (
          (b.whatsapp_messages_opt_in AND b.whatsapp_message_opt_in_at IS NOT NULL)
          OR (b.whatsapp_reminders_opt_in AND b.whatsapp_opt_in_at IS NOT NULL)
        )
        AND job.appointment_at > clock_timestamp();
    ELSIF job.event_type = 'thank_you' THEN
      eligible := b.status = 'completed'
        AND (
          (b.whatsapp_messages_opt_in AND b.whatsapp_message_opt_in_at IS NOT NULL)
          OR (b.whatsapp_reminders_opt_in AND b.whatsapp_opt_in_at IS NOT NULL)
        );
    ELSIF job.event_type = 'payment_reminder' THEN
      eligible := b.status IN ('confirmed', 'completed')
        AND b.amount > b.advance_paid
        AND (
          (b.whatsapp_messages_opt_in AND b.whatsapp_message_opt_in_at IS NOT NULL)
          OR (b.whatsapp_reminders_opt_in AND b.whatsapp_opt_in_at IS NOT NULL)
        );
    END IF;
  END IF;

  IF NOT eligible
    OR recipient IS NULL
    OR EXISTS(SELECT 1 FROM public.whatsapp_suppressions WHERE whatsapp_suppressions.phone = recipient)
  THEN
    UPDATE public.whatsapp_reminder_jobs SET status = 'cancelled', error_code = 'no_longer_eligible', updated_at = clock_timestamp() WHERE id = p_id;
    RETURN;
  END IF;

  UPDATE public.whatsapp_reminder_jobs
    SET status = 'sending',
        attempts = attempts + 1,
        recipient_phone = recipient,
        lease_until = clock_timestamp() + interval '5 minutes',
        updated_at = clock_timestamp()
    WHERE id = p_id;

  RETURN QUERY SELECT
    job.id,
    recipient,
    job.recipient_role,
    job.event_type,
    b.client_name,
    COALESCE(NULLIF(trim(p.owner_name), ''), COALESCE(p.business_name, 'Artist')),
    COALESCE(NULLIF(trim(p.business_name), ''), 'Your artist'),
    b.service_name,
    job.appointment_at,
    b.amount,
    b.advance_paid,
    COALESCE(p.upi_id, '');
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_whatsapp_reminder(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_whatsapp_reminder(uuid, uuid) TO service_role;
