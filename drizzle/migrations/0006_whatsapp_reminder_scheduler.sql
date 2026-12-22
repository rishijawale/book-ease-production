-- The cron job stays inert until the owner stores the project secret API key in
-- Vault as `bookease_scheduler_key`. The Edge Function has a separate send switch.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

SELECT cron.schedule(
  'bookease-whatsapp-reminders',
  '* * * * *',
  $schedule$
    SELECT net.http_post(
      url := 'https://hmodfneztkgodqqkrkdh.supabase.co/functions/v1/whatsapp-reminders',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', decrypted_secret),
      body := '{}'::jsonb
    )
    FROM vault.decrypted_secrets
    WHERE name = 'bookease_scheduler_key';
  $schedule$
);
