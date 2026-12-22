CREATE FUNCTION public.set_booking_services(p_booking_id uuid, p_service_ids uuid[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  owner uuid := auth.uid();
  wanted integer := COALESCE(cardinality(p_service_ids), 0);
BEGIN
  IF owner IS NULL THEN RAISE EXCEPTION 'Sign in to edit bookings.'; END IF;
  IF wanted > 10 OR array_position(p_service_ids, NULL) IS NOT NULL
    OR (SELECT count(DISTINCT x) FROM unnest(p_service_ids) AS x) <> wanted THEN
    RAISE EXCEPTION 'Choose up to 10 different services.';
  END IF;
  PERFORM 1 FROM public.bookings b WHERE b.id = p_booking_id AND b.user_id = owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.'; END IF;
  IF (SELECT count(*) FROM public.services s WHERE s.id = ANY(p_service_ids) AND s.user_id = owner) <> wanted THEN
    RAISE EXCEPTION 'A selected service is not on your menu.';
  END IF;
  IF wanted = 0 THEN
    DELETE FROM public.booking_services bs WHERE bs.booking_id = p_booking_id;
    RETURN;
  END IF;
  -- Lines whose service was later deleted from the menu stay as booked.
  DELETE FROM public.booking_services bs
    WHERE bs.booking_id = p_booking_id AND bs.service_id IS NOT NULL AND NOT (bs.service_id = ANY(p_service_ids));
  -- Kept lines keep the price they were booked at; only their order changes.
  UPDATE public.booking_services bs SET position = (picked.ord - 1)::smallint
    FROM unnest(p_service_ids) WITH ORDINALITY AS picked(id, ord)
    WHERE bs.booking_id = p_booking_id AND bs.service_id = picked.id;
  INSERT INTO public.booking_services(booking_id, user_id, service_id, service_name, price_inr, duration_minutes, position)
  SELECT p_booking_id, owner, s.id, s.name, s.price_inr, s.duration_minutes, (picked.ord - 1)::smallint
    FROM unnest(p_service_ids) WITH ORDINALITY AS picked(id, ord)
    JOIN public.services s ON s.id = picked.id AND s.user_id = owner
    WHERE NOT EXISTS (SELECT 1 FROM public.booking_services bs WHERE bs.booking_id = p_booking_id AND bs.service_id = s.id);
END; $function$;

REVOKE ALL ON FUNCTION public.set_booking_services(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_booking_services(uuid, uuid[]) TO authenticated, service_role;
