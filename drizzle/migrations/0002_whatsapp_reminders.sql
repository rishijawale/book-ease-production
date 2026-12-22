-- Automated, opt-in appointment reminders. No existing booking is opted in or enabled.
ALTER TABLE public.bookings ADD COLUMN whatsapp_reminders_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE public.bookings ADD COLUMN whatsapp_opt_in_at timestamptz;
ALTER TABLE public.bookings ADD COLUMN whatsapp_revision bigint NOT NULL DEFAULT 0;
CREATE TABLE public.whatsapp_reminder_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.whatsapp_suppressions (
  phone text PRIMARY KEY CHECK (phone ~ '^91[6-9][0-9]{9}$'),
  opted_out_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.whatsapp_reminder_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  appointment_at timestamptz NOT NULL,
  offset_hours smallint NOT NULL CHECK (offset_hours IN (24,2)),
  due_at timestamptz NOT NULL,
  booking_revision bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','claimed','sending','accepted','sent','delivered','read','failed','unknown','cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  claim_token uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  recipient_phone text,
  provider_message_id text UNIQUE,
  error_code text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, appointment_at, offset_hours)
);
ALTER TABLE public.whatsapp_reminder_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_suppressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_reminder_jobs ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.whatsapp_reminder_settings, public.whatsapp_reminder_jobs TO authenticated;
GRANT ALL ON public.whatsapp_reminder_settings, public.whatsapp_suppressions, public.whatsapp_reminder_jobs TO service_role;
CREATE POLICY whatsapp_settings_owner_read ON public.whatsapp_reminder_settings FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE POLICY whatsapp_jobs_owner_read ON public.whatsapp_reminder_jobs FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE INDEX whatsapp_jobs_due_idx ON public.whatsapp_reminder_jobs(due_at, next_attempt_at) WHERE status IN ('pending','claimed','sending');
--> statement-breakpoint
CREATE FUNCTION public.track_booking_whatsapp_consent()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.whatsapp_revision:=0;
    NEW.whatsapp_opt_in_at:=CASE WHEN NEW.whatsapp_reminders_opt_in THEN clock_timestamp() ELSE NULL END;
  ELSE
    NEW.whatsapp_revision:=OLD.whatsapp_revision;
    IF ROW(NEW.booking_date,NEW.booking_time,NEW.status,NEW.client_phone,NEW.client_name,NEW.service_name,NEW.whatsapp_reminders_opt_in)
      IS DISTINCT FROM ROW(OLD.booking_date,OLD.booking_time,OLD.status,OLD.client_phone,OLD.client_name,OLD.service_name,OLD.whatsapp_reminders_opt_in) THEN
      NEW.whatsapp_revision:=OLD.whatsapp_revision+1;
    END IF;
    NEW.whatsapp_opt_in_at:=CASE
      WHEN NOT NEW.whatsapp_reminders_opt_in THEN NULL
      WHEN NOT OLD.whatsapp_reminders_opt_in OR NEW.client_phone IS DISTINCT FROM OLD.client_phone THEN clock_timestamp()
      ELSE OLD.whatsapp_opt_in_at END;
    -- Changing the recipient requires a fresh explicit opt-in, not inherited permission.
    IF NEW.client_phone IS DISTINCT FROM OLD.client_phone THEN
      NEW.whatsapp_reminders_opt_in:=false; NEW.whatsapp_opt_in_at:=NULL;
    END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER bookings_whatsapp_consent BEFORE INSERT OR UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.track_booking_whatsapp_consent();
REVOKE ALL ON FUNCTION public.track_booking_whatsapp_consent() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE FUNCTION public.sync_booking_whatsapp_reminders(p_booking_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE b public.bookings%ROWTYPE; appointment timestamptz; recipient text;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id=p_booking_id;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.whatsapp_reminder_jobs SET status='cancelled', claim_token=NULL, lease_until=NULL, updated_at=clock_timestamp()
    WHERE booking_id=b.id AND status IN ('pending','claimed');
  IF b.status<>'confirmed' OR NOT b.whatsapp_reminders_opt_in OR b.whatsapp_opt_in_at IS NULL OR b.booking_time IS NULL
    OR NOT EXISTS(SELECT 1 FROM public.whatsapp_reminder_settings WHERE user_id=b.user_id AND enabled) THEN RETURN; END IF;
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
CREATE FUNCTION public.on_booking_whatsapp_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN PERFORM public.sync_booking_whatsapp_reminders(NEW.id); RETURN NEW; END; $$;
CREATE TRIGGER bookings_whatsapp_reminders AFTER INSERT OR UPDATE OF booking_date,booking_time,status,client_phone,client_name,service_name,whatsapp_reminders_opt_in
ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.on_booking_whatsapp_change();
REVOKE ALL ON FUNCTION public.sync_booking_whatsapp_reminders(uuid), public.on_booking_whatsapp_change() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE FUNCTION public.set_whatsapp_reminders(p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE owner_id uuid:=auth.uid(); booking uuid;
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Sign in to change reminder preferences.'; END IF;
  IF p_enabled IS NULL THEN RAISE EXCEPTION 'Choose enabled or disabled.'; END IF;
  INSERT INTO public.whatsapp_reminder_settings(user_id,enabled) VALUES(owner_id,p_enabled)
    ON CONFLICT(user_id) DO UPDATE SET enabled=EXCLUDED.enabled,updated_at=clock_timestamp();
  FOR booking IN SELECT id FROM public.bookings WHERE user_id=owner_id LOOP
    PERFORM public.sync_booking_whatsapp_reminders(booking);
  END LOOP;
END; $$;
REVOKE ALL ON FUNCTION public.set_whatsapp_reminders(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_whatsapp_reminders(boolean) TO authenticated;
--> statement-breakpoint
-- Separate RPC avoids ambiguous PostgREST overloads of the original booking RPC.
CREATE FUNCTION public.create_public_booking_with_reminders(
  p_slug text,p_service_id uuid,p_date date,p_time text,p_client_name text,p_client_phone text,
  p_client_email text DEFAULT NULL,p_venue text DEFAULT NULL,p_notes text DEFAULT NULL,p_whatsapp_opt_in boolean DEFAULT false
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE booking uuid;
BEGIN
  booking:=public.create_public_booking(p_slug,p_service_id,p_date,p_time,p_client_name,p_client_phone,p_client_email,p_venue,p_notes);
  IF COALESCE(p_whatsapp_opt_in,false) THEN UPDATE public.bookings SET whatsapp_reminders_opt_in=true WHERE id=booking; END IF;
  RETURN booking;
END; $$;
REVOKE ALL ON FUNCTION public.create_public_booking_with_reminders(text,uuid,date,text,text,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_booking_with_reminders(text,uuid,date,text,text,text,text,text,text,boolean) TO anon,authenticated,service_role;
--> statement-breakpoint
CREATE FUNCTION public.claim_whatsapp_reminders(p_limit integer DEFAULT 25)
RETURNS TABLE(job_id uuid,token uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  UPDATE public.whatsapp_reminder_jobs SET status='unknown',error_code='worker_interrupted',updated_at=clock_timestamp()
    WHERE status='sending' AND lease_until<clock_timestamp();
  UPDATE public.whatsapp_reminder_jobs SET status='cancelled',error_code='expired',updated_at=clock_timestamp()
    WHERE status IN ('pending','claimed') AND (due_at<clock_timestamp()-interval '30 minutes' OR appointment_at<=clock_timestamp());
  RETURN QUERY WITH candidates AS (
    SELECT id FROM public.whatsapp_reminder_jobs WHERE
      (status='pending' OR (status='claimed' AND lease_until<clock_timestamp()))
      AND due_at<=clock_timestamp() AND next_attempt_at<=clock_timestamp() AND attempts<3
      ORDER BY due_at FOR UPDATE SKIP LOCKED LIMIT LEAST(GREATEST(p_limit,1),100)
  ) UPDATE public.whatsapp_reminder_jobs j SET status='claimed',claim_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '5 minutes',updated_at=clock_timestamp()
    FROM candidates c WHERE j.id=c.id RETURNING j.id,j.claim_token;
END; $$;
CREATE FUNCTION public.prepare_whatsapp_reminder(p_id uuid,p_token uuid)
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
    OR EXISTS(SELECT 1 FROM public.whatsapp_suppressions WHERE whatsapp_suppressions.phone=recipient) THEN
    UPDATE public.whatsapp_reminder_jobs SET status='cancelled',error_code='no_longer_eligible',updated_at=clock_timestamp() WHERE id=p_id; RETURN;
  END IF;
  UPDATE public.whatsapp_reminder_jobs SET status='sending',attempts=attempts+1,recipient_phone=recipient,lease_until=clock_timestamp()+interval '5 minutes',updated_at=clock_timestamp() WHERE id=p_id;
  RETURN QUERY SELECT job.id,recipient,b.client_name,COALESCE(p.business_name,'Your artist'),b.service_name,job.appointment_at FROM public.profiles p WHERE p.id=b.user_id;
END; $$;
CREATE FUNCTION public.finish_whatsapp_reminder(p_id uuid,p_token uuid,p_outcome text,p_message_id text DEFAULT NULL,p_error_code text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF p_outcome NOT IN ('accepted','failed','unknown','retry') THEN RAISE EXCEPTION 'Invalid reminder outcome.'; END IF;
  UPDATE public.whatsapp_reminder_jobs SET
    status=CASE WHEN status IN ('delivered','read','sent') THEN status
      WHEN p_outcome='retry' AND attempts<3 THEN 'pending' WHEN p_outcome='retry' THEN 'failed' ELSE p_outcome END,
    provider_message_id=COALESCE(provider_message_id,p_message_id),error_code=left(p_error_code,100),
    next_attempt_at=clock_timestamp()+interval '5 minutes',updated_at=clock_timestamp()
    WHERE id=p_id AND claim_token=p_token AND status IN ('sending','accepted','sent','delivered','read');
END; $$;
REVOKE ALL ON FUNCTION public.claim_whatsapp_reminders(integer),public.prepare_whatsapp_reminder(uuid,uuid),public.finish_whatsapp_reminder(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_reminders(integer),public.prepare_whatsapp_reminder(uuid,uuid),public.finish_whatsapp_reminder(uuid,uuid,text,text,text) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.record_whatsapp_delivery(p_message_id text,p_status text,p_phone text,p_job_id uuid DEFAULT NULL,p_error_code text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF p_status NOT IN ('sent','delivered','read','failed') THEN RETURN; END IF;
  UPDATE public.whatsapp_reminder_jobs SET
    status=CASE WHEN status='read' THEN 'read' WHEN status='delivered' AND p_status<>'read' THEN 'delivered'
      WHEN status='sent' AND p_status='sent' THEN 'sent' ELSE p_status END,
    provider_message_id=COALESCE(provider_message_id,p_message_id),error_code=CASE WHEN p_status='failed' THEN left(p_error_code,100) ELSE error_code END,updated_at=clock_timestamp()
    WHERE recipient_phone=p_phone AND (provider_message_id=p_message_id OR (id=p_job_id AND provider_message_id IS NULL))
      AND status IN ('sending','unknown','accepted','sent','delivered','read','failed');
END; $$;
CREATE FUNCTION public.suppress_whatsapp_recipient(p_phone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF p_phone !~ '^91[6-9][0-9]{9}$' THEN RETURN; END IF;
  INSERT INTO public.whatsapp_suppressions(phone) VALUES(p_phone) ON CONFLICT(phone) DO NOTHING;
  UPDATE public.whatsapp_reminder_jobs j SET status='cancelled',error_code='opted_out',updated_at=clock_timestamp()
    FROM public.bookings b WHERE j.booking_id=b.id AND j.status IN ('pending','claimed')
    AND regexp_replace(COALESCE(b.client_phone,''),'[^0-9]','','g') IN (p_phone,substr(p_phone,3));
END; $$;
REVOKE ALL ON FUNCTION public.record_whatsapp_delivery(text,text,text,uuid,text), public.suppress_whatsapp_recipient(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_whatsapp_delivery(text,text,text,uuid,text), public.suppress_whatsapp_recipient(text) TO service_role;
