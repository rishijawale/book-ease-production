ALTER TABLE public.bookings ADD COLUMN whatsapp_messages_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE public.bookings ADD COLUMN whatsapp_message_opt_in_at timestamptz;
CREATE TABLE public.whatsapp_message_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  request_key uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('confirm','reminder','payment','thanks')),
  recipient_phone text NOT NULL,
  send_token uuid NOT NULL DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'sending' CHECK(status IN ('sending','accepted','sent','delivered','read','failed','unknown')),
  provider_message_id text UNIQUE,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id,request_key)
);
ALTER TABLE public.whatsapp_message_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.whatsapp_message_requests TO authenticated;
GRANT ALL ON public.whatsapp_message_requests TO service_role;
CREATE POLICY whatsapp_messages_owner_read ON public.whatsapp_message_requests FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE INDEX whatsapp_messages_booking_idx ON public.whatsapp_message_requests(booking_id,created_at DESC);
--> statement-breakpoint
CREATE FUNCTION public.track_booking_whatsapp_message_consent()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.whatsapp_message_opt_in_at:=CASE WHEN NEW.whatsapp_messages_opt_in THEN clock_timestamp() ELSE NULL END;
  ELSIF NEW.client_phone IS DISTINCT FROM OLD.client_phone THEN
    NEW.whatsapp_messages_opt_in:=false; NEW.whatsapp_message_opt_in_at:=NULL;
  ELSE
    NEW.whatsapp_message_opt_in_at:=CASE WHEN NOT NEW.whatsapp_messages_opt_in THEN NULL
      WHEN NOT OLD.whatsapp_messages_opt_in THEN clock_timestamp() ELSE OLD.whatsapp_message_opt_in_at END;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER bookings_whatsapp_message_consent BEFORE INSERT OR UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.track_booking_whatsapp_message_consent();
REVOKE ALL ON FUNCTION public.track_booking_whatsapp_message_consent() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE FUNCTION public.prepare_booking_whatsapp_message(p_booking_id uuid,p_kind text,p_request_key uuid)
RETURNS TABLE(request_id uuid,send_token uuid,should_send boolean,send_status text,phone text,client_name text,business_name text,service_name text,appointment_date text,appointment_time text,amount numeric,advance_paid numeric,upi_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE b public.bookings%ROWTYPE; owner_id uuid:=auth.uid(); recipient text; existing public.whatsapp_message_requests%ROWTYPE;
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Sign in to send WhatsApp messages.'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('confirm','reminder','payment','thanks') OR p_request_key IS NULL THEN RAISE EXCEPTION 'Choose a valid message action.'; END IF;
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
REVOKE ALL ON FUNCTION public.prepare_booking_whatsapp_message(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_booking_whatsapp_message(uuid,text,uuid) TO authenticated;
--> statement-breakpoint
CREATE FUNCTION public.finish_booking_whatsapp_message(p_id uuid,p_token uuid,p_outcome text,p_message_id text DEFAULT NULL,p_error_code text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF p_outcome NOT IN ('accepted','failed','unknown') THEN RAISE EXCEPTION 'Invalid message outcome.'; END IF;
  UPDATE public.whatsapp_message_requests SET status=CASE WHEN status IN ('sent','delivered','read') THEN status ELSE p_outcome END,
    provider_message_id=COALESCE(provider_message_id,p_message_id),error_code=left(p_error_code,100),updated_at=clock_timestamp()
    WHERE id=p_id AND send_token=p_token AND status IN ('sending','accepted','sent','delivered','read');
END; $$;
CREATE FUNCTION public.record_booking_whatsapp_delivery(p_message_id text,p_status text,p_phone text,p_request_id uuid DEFAULT NULL,p_error_code text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF p_status NOT IN ('sent','delivered','read','failed') THEN RETURN; END IF;
  UPDATE public.whatsapp_message_requests SET status=CASE WHEN status='read' THEN 'read'
      WHEN status='delivered' AND p_status<>'read' THEN 'delivered' ELSE p_status END,
    provider_message_id=COALESCE(provider_message_id,p_message_id),error_code=CASE WHEN p_status='failed' THEN left(p_error_code,100) ELSE error_code END,updated_at=clock_timestamp()
    WHERE recipient_phone=p_phone AND (provider_message_id=p_message_id OR (id=p_request_id AND provider_message_id IS NULL))
      AND status IN ('sending','unknown','accepted','sent','delivered','read','failed');
END; $$;
REVOKE ALL ON FUNCTION public.finish_booking_whatsapp_message(uuid,uuid,text,text,text),public.record_booking_whatsapp_delivery(text,text,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_booking_whatsapp_message(uuid,uuid,text,text,text),public.record_booking_whatsapp_delivery(text,text,text,uuid,text) TO service_role;
