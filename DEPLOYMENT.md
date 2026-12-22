# BookEase deployment

The production app is the Cloudflare Worker `book-ease-production` at
https://book-ease-production.rushikeshjawale2006.workers.dev/.

Cloudflare Builds watches the `main` branch of
https://github.com/rishijawale/book-ease-production. Each push to `main` runs
`npm run build` and then `npm run deploy` from the repository root.

Develop locally, run `npm test` and `npm run build`, then push the reviewed code
to `main`. Check the Cloudflare build result and the live app after deployment.
Database migrations and Supabase Edge Functions are deployed to Supabase
separately; a GitHub push does not apply them automatically.

Cloudflare Builds provides the Supabase project URL and publishable key as
build variables. Keep service-role keys, Meta access tokens, and other server
secrets out of Git and client-side variables.
