import { test } from 'node:test';
import assert from 'node:assert/strict';

// Read-only integration checks. Run with TEST_ARTIST_SLUG set to an existing published page.
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
async function request(path, init = {}) {
  assert.ok(url && key, 'Cloud public configuration is required');
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init, headers: { apikey: key, 'Content-Type': 'application/json' },
  });
  assert.equal(response.status, 200, 'Read should succeed without exposing private data');
  return response.json();
}
test('signed-out callers cannot read full artist profiles', async () => {
  assert.deepEqual(await request('profiles?select=*'), []);
});
test('public booking pages expose only page-visible artist fields', async () => {
  const slug = process.env.TEST_ARTIST_SLUG;
  assert.ok(slug, 'Set TEST_ARTIST_SLUG to an existing published artist page');
  const rows = await request('rpc/get_public_artist_profile', {
    method: 'POST', body: JSON.stringify({ p_slug: slug }),
  });
  assert.equal(rows.length, 1, 'Published artist remains available');
  assert.equal(rows[0].slug, slug);
  assert.equal(rows[0].onboarded, true);
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'id', 'business_name', 'owner_name', 'city', 'instagram', 'upi_id',
    'profile_photo_url', 'slug', 'bio', 'onboarded',
  ].sort());
});
test('public profile lookup does not enumerate artists without a slug', async () => {
  assert.deepEqual(await request('rpc/get_public_artist_profile', {
    method: 'POST', body: JSON.stringify({ p_slug: null }),
  }), []);
});
