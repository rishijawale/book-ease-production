import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import vm from "node:vm";

test("push alerts contain no client details and open bookings", async () => {
  const events = {};
  let alert, target;
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      addEventListener: (name, fn) => (events[name] = fn),
      registration: { showNotification: (title, options) => (alert = { title, ...options }) },
      clients: { openWindow: (url) => (target = url) },
    },
  });
  for (const kind of [0, 2, 24]) {
    events.push({ data: { json: () => ({ kind, client_name: "Private" }) }, waitUntil() {} });
    assert.ok(kind ? alert.body.includes(kind + " hours") : alert.title.includes("New online"));
    assert.ok(!JSON.stringify(alert).includes("Private"));
  }
  events.notificationclick({ notification: { close() {} }, waitUntil() {} });
  assert.equal(target, "/bookings");
});

test("artist push respects device ownership, schedule, retries and cancellations", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create table auth.users(id uuid primary key);
 create table public.bookings(id uuid primary key default gen_random_uuid(),user_id uuid,created_at timestamptz default now(),booking_date date,booking_time time,source text,status text);
 create schema net;create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns int language sql as 'select 1';
 create schema cron;create function cron.schedule(text,text,text) returns int language sql as 'select 1';`);
    await db.exec(readFileSync("supabase/migrations/20270101120000_artist_web_push.sql", "utf8"));
    await db.exec(`insert into auth.users values(gen_random_uuid()),(gen_random_uuid());
 insert into push_devices(user_id,endpoint,keys,enabled_at) select id,id::text,'{}',now()-interval '1 day' from auth.users;
 insert into bookings(user_id,source,status) select user_id,'online','pending' from push_devices limit 1;
 insert into bookings(user_id,source,status,created_at,booking_date,booking_time)
 select user_id,'manual','confirmed',now()-interval '1 day',t::date,t::time from bookings cross join
 (select (now() at time zone 'Asia/Kolkata')+make_interval(hours=>h)-interval '1 minute' t from unnest(array[2,24]) h) z;
 select tick_push(); select tick_push();`);
    const claims = async () =>
      (await db.query("select kind from claim_push() order by kind")).rows.map((x) => x.kind);
    assert.deepEqual(await claims(), [0, 2, 24]);
    assert.deepEqual(await claims(), []);
    await db.exec(
      `update push_dispatch set retry_at=now();update bookings set status='cancelled' where source='online';update bookings set booking_date=booking_date+1 where source='manual';`,
    );
    assert.deepEqual(await claims(), []);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from push_config"), /permission denied/);
    await assert.rejects(db.query("select * from claim_push()"), /permission denied/);
  } finally {
    await db.close();
  }
});
