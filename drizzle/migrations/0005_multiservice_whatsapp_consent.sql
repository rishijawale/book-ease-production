-- Keep the existing multi-service booking RPC unchanged for older clients.
CREATE FUNCTION public.create_public_booking_for_services_with_reminders(
  p_slug text, p_service_ids uuid[], p_date date, p_time text,
  p_client_name text, p_client_phone text, p_client_email text DEFAULT NULL,
  p_venue text DEFAULT NULL, p_notes text DEFAULT NULL, p_whatsapp_opt_in boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result jsonb; booking_id uuid;
BEGIN
  result:=public.create_public_booking_for_services(p_slug,p_service_ids,p_date,p_time,
    p_client_name,p_client_phone,p_client_email,p_venue,p_notes);
  IF COALESCE(p_whatsapp_opt_in,false) THEN
    booking_id:=(result->>'booking_id')::uuid;
    UPDATE public.bookings SET whatsapp_reminders_opt_in=true WHERE id=booking_id;
  END IF;
  RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.create_public_booking_for_services_with_reminders(text,uuid[],date,text,text,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_booking_for_services_with_reminders(text,uuid[],date,text,text,text,text,text,text,boolean) TO anon,authenticated,service_role;
