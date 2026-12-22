-- These operations require an authenticated artist or run only as an event trigger.
revoke execute on function public.prepare_booking_whatsapp_message(uuid, text, uuid) from anon;
revoke execute on function public.set_whatsapp_reminders(boolean) from anon;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
