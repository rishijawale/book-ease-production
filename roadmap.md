# Current work

- [x] Correct the sign-in handoff for Google and email confirmation.
- [x] Recover missing owner profiles and prevent silent setup saves.
- [x] Explain email confirmation and Google-only account sign-in.
- [x] Check signed-in setup, public profile privacy, and required package updates.
## CRM reliability fixes

Completed locally:
- [x] Filter service management and booking choices by the authenticated artist.
- [x] Handle service visibility failures and failed record loads with retry feedback.
- [x] Validate booking/client contacts, real calendar dates, times, amounts and service duration.
- [x] Normalize Indian mobile numbers, including +91 formatting.
- [x] Reset new booking forms completely and keep client edits stable while typing.
- [x] Use local calendar date keys and make every calendar appointment accessible.
- [x] Share outstanding-balance calculations; include completed unpaid bookings and exclude cancellations.
- [x] Count upcoming bookings independently of the preview limit.
- [x] Clarify booking requests and distinguish booking balances from transaction history.
- [x] Add npm test with eight regression tests, including multiple time zones.

Remaining backend work:
- [ ] Enforce booking ownership, trusted service prices, contact validation and available slots in PostgreSQL.
- [ ] Prevent concurrent overlapping bookings and expose safe public availability.
- [ ] Implement a payment/refund transaction workflow.
- [ ] Implement complete account deletion through a trusted server endpoint.
- [ ] Implement automated reminders.

Verification: TypeScript and production build passed. Targeted ESLint has no errors (one existing Fast Refresh warning). Browser checked owner service filtering, client rename persistence, invalid phone rejection and cancelled balances. No database schema changes were applied in this pass.


## Secure booking implementation (prepared locally, deployment blocked)

- [x] Inspect live schema and existing booking conflicts without modifying records.
- [x] Prepare tracked 0001 migration with safe availability/public booking RPCs, ownership and field checks, booking duration snapshots, and serialized overlap checks.
- [x] Replace arbitrary public time entry with available IST slots and refresh after conflicts.
- [x] Add artist duration editing, preserve unchanged legacy contacts, and disable saves when migration support is unavailable.
- [x] Verify 21 local assertions/subtests with isolated PostgreSQL, including roles and RLS; TypeScript and production build pass.
- [ ] Apply migration to the live Supabase database.
- [ ] Verify real multi-session concurrency and anonymous PostgREST flow after deployment.

See docs/secure-booking-rollout.md for deployment order, current limitations, and verification.
