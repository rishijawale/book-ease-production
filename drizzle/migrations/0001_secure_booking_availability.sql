-- Existing overlapping appointments are preserved. Every new reservation or schedule change
-- is serialized on its artist profile and checked against ALL non-cancelled appointments.
-- VOLATILE PL/pgSQL statements get fresh READ COMMITTED snapshots after the row lock.
-- Other isolation levels are rejected rather than allowing a stale conflict check.
ALTER TABLE public.bookings ADD COLUMN duration_minutes integer;
UPDATE public.bookings b SET duration_minutes = COALESCE(
  (SELECT s.duration_minutes FROM public.services s WHERE s.id = b.service_id AND s.user_id = b.user_id), 60
);
ALTER TABLE public.bookings ALTER COLUMN duration_minutes SET NOT NULL;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_duration_valid CHECK (duration_minutes BETWEEN 15 AND 1440);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.validate_artist_booking_settings()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.working_hours IS NULL OR jsonb_typeof(NEW.working_hours) <> 'object'
     OR COALESCE(NEW.working_hours->>'start', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     OR COALESCE(NEW.working_hours->>'end', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
    RAISE EXCEPTION 'Enter valid opening and closing times (HH:MM).';
  END IF;
  IF (NEW.working_hours->>'start')::time >= (NEW.working_hours->>'end')::time THEN
    RAISE EXCEPTION 'Closing time must be after opening time. Overnight hours are not supported.';
  END IF;
  IF NEW.available_days IS NULL OR NOT NEW.available_days <@ ARRAY['mon','tue','wed','thu','fri','sat','sun']::text[]
     OR array_position(NEW.available_days, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Choose valid available days.';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER profiles_validate_booking_settings BEFORE INSERT OR UPDATE OF working_hours, available_days
ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.validate_artist_booking_settings();
REVOKE ALL ON FUNCTION public.validate_artist_booking_settings() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.services ADD CONSTRAINT services_duration_valid CHECK (duration_minutes BETWEEN 15 AND 1440) NOT VALID;
ALTER TABLE public.services ADD CONSTRAINT services_price_valid CHECK (price_inr >= 0) NOT VALID;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.enforce_booking_rules()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  artist public.profiles%ROWTYPE;
  svc public.services%ROWTYPE;
  schedule_changed boolean;
  service_changed boolean;
  phone text;
  start_at timestamp;
  end_at timestamp;
  day_key text;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Booking writes require READ COMMITTED transaction isolation.';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Booking ownership cannot be changed.';
  END IF;
  -- Profile updates (hours/days) use the same row lock automatically.
  SELECT * INTO artist FROM public.profiles WHERE id = NEW.user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Artist profile not found.'; END IF;

  service_changed := TG_OP = 'INSERT' OR NEW.service_id IS DISTINCT FROM OLD.service_id;
  IF NEW.service_id IS NOT NULL THEN
    SELECT * INTO svc FROM public.services WHERE id = NEW.service_id AND user_id = NEW.user_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'The service does not belong to this artist.'; END IF;
    IF service_changed AND NOT svc.active THEN RAISE EXCEPTION 'The service is no longer available.'; END IF;
  END IF;
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clients WHERE id = NEW.client_id AND user_id = NEW.user_id
  ) THEN RAISE EXCEPTION 'The client does not belong to this artist.'; END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.duration_minutes := COALESCE(NEW.duration_minutes, svc.duration_minutes, 60);
  ELSIF service_changed THEN
    NEW.duration_minutes := COALESCE(svc.duration_minutes, NEW.duration_minutes, 60);
  END IF;
  IF NEW.duration_minutes IS NULL OR NEW.duration_minutes NOT BETWEEN 15 AND 1440 THEN
    RAISE EXCEPTION 'Duration must be between 15 and 1440 minutes.';
  END IF;
  IF NEW.amount IS NULL OR NEW.advance_paid IS NULL OR NEW.amount::text IN ('NaN','Infinity','-Infinity')
     OR NEW.advance_paid::text IN ('NaN','Infinity','-Infinity')
     OR NEW.amount < 0 OR NEW.advance_paid < 0 OR NEW.advance_paid > NEW.amount THEN
    RAISE EXCEPTION 'Amounts must be non-negative and advance cannot exceed booking amount.';
  END IF;
  IF length(btrim(NEW.client_name)) NOT BETWEEN 1 AND 200 OR length(btrim(NEW.service_name)) NOT BETWEEN 1 AND 200
     OR length(COALESCE(NEW.venue, '')) > 1000 OR length(COALESCE(NEW.notes, '')) > 5000 THEN
    RAISE EXCEPTION 'Enter a name and service; names must be at most 200 characters, venue 1000 and notes 5000.';
  END IF;
  NEW.client_name := btrim(NEW.client_name);
  IF TG_OP = 'INSERT' OR NEW.client_phone IS DISTINCT FROM OLD.client_phone THEN
    phone := regexp_replace(COALESCE(NEW.client_phone, ''), '[[:space:]()+-]', '', 'g');
    IF length(phone) = 12 AND left(phone, 2) = '91' THEN phone := substr(phone, 3); END IF;
    IF phone <> '' AND phone !~ '^[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'Enter a valid Indian mobile number.'; END IF;
    NEW.client_phone := NULLIF(phone, '');
  END IF;
  IF TG_OP = 'INSERT' OR NEW.client_email IS DISTINCT FROM OLD.client_email THEN
    NEW.client_email := NULLIF(btrim(NEW.client_email), '');
    IF NEW.client_email IS NOT NULL AND (length(NEW.client_email) > 254 OR NEW.client_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN
      RAISE EXCEPTION 'Enter a valid email address.';
    END IF;
  END IF;

  schedule_changed := TG_OP = 'INSERT'
    OR NEW.booking_date IS DISTINCT FROM OLD.booking_date
    OR NEW.booking_time IS DISTINCT FROM OLD.booking_time
    OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes
    OR (NEW.service_id IS NOT NULL AND NEW.service_id IS DISTINCT FROM OLD.service_id)
    OR (OLD.status = 'cancelled' AND NEW.status <> 'cancelled');
  IF schedule_changed AND NEW.status <> 'cancelled' THEN
    IF NEW.booking_date IS NULL OR NEW.booking_time IS NULL THEN RAISE EXCEPTION 'Choose an appointment date and time.'; END IF;
    start_at := NEW.booking_date + NEW.booking_time;
    end_at := start_at + make_interval(mins => NEW.duration_minutes);
    IF start_at <= clock_timestamp() AT TIME ZONE 'Asia/Kolkata' THEN RAISE EXCEPTION 'Choose a future appointment time (India time).'; END IF;
    day_key := (ARRAY['sun','mon','tue','wed','thu','fri','sat'])[extract(dow FROM NEW.booking_date)::integer + 1];
    IF NOT day_key = ANY(artist.available_days) THEN RAISE EXCEPTION 'The artist is not available on this day.'; END IF;
    IF NEW.booking_time < (artist.working_hours->>'start')::time
       OR end_at > NEW.booking_date + (artist.working_hours->>'end')::time THEN
      RAISE EXCEPTION 'The appointment must fit within the artist working hours.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.user_id = NEW.user_id
      AND b.id <> NEW.id AND b.status <> 'cancelled' AND b.booking_time IS NOT NULL
      AND b.booking_date + b.booking_time < end_at
      AND b.booking_date + b.booking_time + make_interval(mins => b.duration_minutes) > start_at) THEN
      RAISE EXCEPTION USING ERRCODE = '23P01', MESSAGE = 'This appointment overlaps another booking. Choose an available time.';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER bookings_enforce_rules BEFORE INSERT OR UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_rules();
REVOKE ALL ON FUNCTION public.enforce_booking_rules() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.get_available_booking_slots(p_slug text, p_service_id uuid, p_date date)
RETURNS TABLE(slot_time text) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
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
--> statement-breakpoint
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
--> statement-breakpoint
DROP POLICY IF EXISTS bookings_public_insert_online ON public.bookings;
REVOKE INSERT ON public.bookings FROM anon;
CREATE INDEX IF NOT EXISTS bookings_artist_active_schedule_idx ON public.bookings(user_id, booking_date) WHERE status <> 'cancelled';
