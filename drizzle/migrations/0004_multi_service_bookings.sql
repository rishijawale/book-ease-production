CREATE TABLE public.booking_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  service_id uuid REFERENCES public.services(id) ON DELETE SET NULL,
  service_name text NOT NULL,
  price_inr numeric NOT NULL CHECK (price_inr >= 0),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 15 AND 1440),
  position smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_services_booking_id_idx ON public.booking_services (booking_id, position);
CREATE INDEX booking_services_user_id_idx ON public.booking_services (user_id);
CREATE INDEX booking_services_service_id_idx ON public.booking_services (service_id);
GRANT SELECT ON public.booking_services TO authenticated;
GRANT ALL ON public.booking_services TO service_role;
ALTER TABLE public.booking_services ENABLE ROW LEVEL SECURITY;
CREATE POLICY booking_services_owner_read ON public.booking_services
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.get_available_booking_slots_for_services(p_slug text, p_service_ids uuid[], p_date date)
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

CREATE FUNCTION public.create_public_booking_for_services(p_slug text, p_service_ids uuid[], p_date date, p_time text,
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
