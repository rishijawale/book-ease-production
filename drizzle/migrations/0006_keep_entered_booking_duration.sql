CREATE OR REPLACE FUNCTION public.enforce_booking_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  -- A duration the artist entered with the new service (several services in one visit) is kept.
  ELSIF service_changed AND NEW.duration_minutes IS NOT DISTINCT FROM OLD.duration_minutes    AND (SELECT count(*) FROM public.booking_services WHERE booking_id = NEW.id) <= 1 THEN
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
END; $function$;

