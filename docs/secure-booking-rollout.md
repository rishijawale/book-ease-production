# Secure booking rollout

## Current deployment status

The local implementation and migration are ready for review. The live migration has not been applied yet. The existing database still uses its old booking permissions. Do not describe the server protections as active until deployment and cloud verification finish.

The new public form requires the availability/create RPCs. It never falls back to unvalidated public table inserts. The artist booking dialog checks backend support before enabling Save. If the migration is absent, records remain viewable and the UI explains that appointment changes are temporarily unavailable.

## Migration

`drizzle/migrations/0001_secure_booking_availability.sql`, registered in the Drizzle journal. Apply it through the authorized Supabase migration connection. Deploy the migration before rolling out the new UI. Do not paste untracked DDL into a production query tool.

Preflight on the live database found five bookings, zero missing times/invalid amounts/mismatched service owners, and one existing overlapping pair (past pending bookings on 2026-07-29). Nothing was deleted or rescheduled. The migration snapshots duration and preserves those rows; future inserts/reschedules must not intersect any non-cancelled reservation.

## Guarantees and policy

- All times use Asia/Kolkata. Public dates are bounded to today through today + 365 days. Public slots advance in 30-minute increments from opening time.
- Pending, confirmed, and completed reservations occupy their stored duration; cancelled appointments do not. Half-open intervals allow adjacent appointments.
- Booking triggers cover direct owner writes as well as RPC requests. A per-artist profile row lock serializes changes; volatile queries see the latest committed reservations after acquiring that lock. Repeatable-read/serializable writes are rejected explicitly.
- Existing appointments keep their duration if the service is edited. Selecting another service snapshots its duration. Artists may supply custom duration for custom bookings.
- Public callers cannot choose owner, price, duration, status, advance, or client IDs. The RPC uses trusted database values and creates/finds a client atomically. Anon direct booking inserts are revoked.
- Public availability returns only available HH:MM strings. No private booking or client details are exposed.
- Unchanged legacy contact data and historical times do not prevent cancellation/notes/payment edits at the database layer.
- Invalid business hours/days and service durations/prices are rejected on new writes.

## Verification

Run `npm test` (Node 22+ with TypeScript stripping support; tested on Node 26). The database suite uses an isolated PGlite PostgreSQL instance with the original schema, privacy migration, roles, RLS and the new migration. It verifies anonymous permissions, trusted booking fields, conflicts, adjacency, cancellation/reconfirmation, duration snapshots, day/time/contact validation, artist isolation, and preservation of old data.

PGlite queues requests through one connection. Its competing-request test is not proof of separate concurrent PostgreSQL transactions. Before enabling production booking, run the same-slot and overlapping-slot races against two independent cloud sessions: exactly one must succeed, and a subsequent availability read must exclude that reservation. Also verify rescheduling against a concurrent create, cancellation/rebooking, profile-hour updates during creation, anonymous RPC calls through PostgREST, and owner authentication via two distinct accounts.

## Remaining work outside this change

Automated pending-request expiry, rate limiting/anti-spam, transaction-based payments/refunds, complete account deletion, notifications and calendar integrations.
