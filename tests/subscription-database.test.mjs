import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const artist = "10000000-0000-0000-0000-000000000011";
const otherArtist = "10000000-0000-0000-0000-000000000012";
const newUser = "10000000-0000-0000-0000-000000000013";
const artistService = "20000000-0000-0000-0000-000000000011";
const otherService = "20000000-0000-0000-0000-000000000012";
const root = new URL("../", import.meta.url);
let date;

async function setup() {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;`);
  await db.exec(
    await readFile(
      new URL("supabase/migrations/20260727042933_bd9f7675-560f-438b-8703-e16eac925a92.sql", root),
      "utf8",
    ),
  );
  await db.exec(`INSERT INTO auth.users(id) VALUES ('${artist}'), ('${otherArtist}');
    UPDATE public.profiles SET onboarded=true, slug=CASE WHEN id='${artist}' THEN 'qa-artist' ELSE 'qa-other' END;
    INSERT INTO public.services(id,user_id,name,price_inr,duration_minutes) VALUES
      ('${artistService}','${artist}','Bridal',1000,60), ('${otherService}','${otherArtist}','Other artist',2000,60);`);
  for (const file of [
    "0000_protect_private_artist_profiles.sql",
    "0001_secure_booking_availability.sql",
    "0002_whatsapp_reminders.sql",
    "0003_cozeo_booking_messages.sql",
    "0004_multi_service_bookings.sql",
    "0005_multiservice_whatsapp_consent.sql",
    "0005_owner_booking_services.sql",
    "0006_keep_entered_booking_duration.sql",
  ]) {
    await db.exec(await readFile(new URL("drizzle/migrations/" + file, root), "utf8"));
  }
  await db.exec(
    await readFile(
      new URL("supabase/migrations/20261222120000_subscriptions_billing.sql", root),
      "utf8",
    ),
  );
  await db.exec(`INSERT INTO auth.users(id) VALUES ('${newUser}');`);
  date = (
    await db.query(
      `SELECT ((clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + 20)::text AS day`,
    )
  ).rows[0].day;
}

async function asService(fn) {
  await db.exec("SET ROLE service_role");
  try {
    return await fn();
  } finally {
    await db.exec("RESET ROLE");
  }
}

async function asUser(userId, fn) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [userId]);
  await db.exec("SET ROLE authenticated");
  try {
    return await fn();
  } finally {
    await db.exec("RESET ROLE");
  }
}

async function asAnon(fn) {
  await db.exec("SET ROLE anon");
  try {
    return await fn();
  } finally {
    await db.exec("RESET ROLE");
  }
}

async function entitlement(userId) {
  return asUser(userId, async () => {
    return (await db.query("SELECT public.get_my_entitlements() AS e")).rows[0].e;
  });
}

async function expireTrial(userId) {
  await db.query(
    `UPDATE public.subscriptions
     SET trial_started_at = now() - interval '3 days', trial_ends_at = now() - interval '1 day'
     WHERE user_id = $1`,
    [userId],
  );
}

async function insertBooking(userId, serviceId, offset, extra = {}) {
  return db.query(
    `INSERT INTO public.bookings(user_id, service_id, service_name, client_name, booking_date, booking_time, amount, advance_paid)
     VALUES($1,$2,'Bridal','Client '||$3, ($4::date + $3::int), '09:00', 1000, $5) RETURNING id`,
    [userId, serviceId, offset, date, extra.advance ?? 0],
  );
}

async function webhook(eventKey, type, payload) {
  return asService(async () => {
    return (
      await db.query("SELECT public.billing_handle_webhook_event($1,$2,$3::jsonb) AS r", [
        eventKey,
        type,
        JSON.stringify(payload),
      ])
    ).rows[0].r;
  });
}

test("subscription billing lifecycle", async (t) => {
  await setup();

  await t.test("plans are seeded and existing/new users get a one-time trial", async () => {
    const plans = (await db.query("SELECT id, price_paise, billing_interval FROM public.plans ORDER BY id"))
      .rows;
    assert.deepEqual(
      plans.map((p) => [p.id, p.price_paise]),
      [
        ["free", 0],
        ["solo_monthly", 39900],
        ["solo_yearly", 399900],
        ["trial", 0],
      ],
    );
    for (const id of [artist, otherArtist, newUser]) {
      const row = (await db.query("SELECT status, trial_ends_at > now() AS active FROM public.subscriptions WHERE user_id=$1", [id])).rows[0];
      assert.equal(row.status, "trialing");
      assert.equal(row.active, true);
    }
    const e = await entitlement(artist);
    assert.equal(e.plan, "trial");
    assert.equal(e.has_solo_access, true);
    assert.equal(e.booking_limit, null);
    assert.equal(e.trial_ends_at != null, true);
  });

  await t.test("owner RLS exposes only the caller subscription", async () => {
    await asUser(artist, async () => {
      const rows = (await db.query("SELECT user_id FROM public.subscriptions")).rows;
      assert.deepEqual(rows.map((r) => r.user_id), [artist]);
      await assert.rejects(db.query("UPDATE public.subscriptions SET status='active'"), /permission denied/);
      await assert.rejects(
        db.query("SELECT public.billing_record_checkout($1,'solo_monthly','x','y','z',39900)", [
          artist,
        ]),
        /permission denied/,
      );
    });
  });

  await t.test("expired trial falls back to Free with 5 bookings per IST calendar month", async () => {
    await expireTrial(artist);
    const e = await entitlement(artist);
    assert.equal(e.plan, "free");
    assert.equal(e.has_solo_access, false);
    assert.equal(e.booking_limit, 5);
    assert.equal(e.bookings_remaining, 5);

    for (let i = 1; i <= 5; i++) {
      await asUser(artist, () => insertBooking(artist, artistService, i));
    }
    const after = await entitlement(artist);
    assert.equal(after.bookings_used_this_month, 5);
    assert.equal(after.bookings_remaining, 0);
    await asUser(artist, () =>
      assert.rejects(insertBooking(artist, artistService, 6), /5 new bookings per calendar month/),
    );

    await asUser(artist, async () => {
      await assert.rejects(
        db.query(
          `INSERT INTO public.payments(user_id, amount, kind) VALUES($1, 100, 'advance')`,
          [artist],
        ),
        /available on Solo/,
      );
      await assert.rejects(
        db.query("SELECT public.set_whatsapp_reminders(true)"),
        /available on Solo/,
      );
      await assert.rejects(
        db.query("SELECT public.prepare_booking_whatsapp_message(gen_random_uuid(),'thanks',gen_random_uuid())"),
        /available on Solo/,
      );
      await assert.rejects(
        db.query("UPDATE public.bookings SET advance_paid=100 WHERE user_id=$1 AND client_name='Client 1'", [
          artist,
        ]),
        /available on Solo/,
      );
      await assert.rejects(
        db.query("UPDATE public.bookings SET whatsapp_reminders_opt_in=true WHERE user_id=$1 AND client_name='Client 1'", [
          artist,
        ]),
        /available on Solo/,
      );
    });
  });

  await t.test("public booking page is disabled on Free and enabled again on Solo", async () => {
    const freeStatus = await asAnon(
      async () => (await db.query("SELECT public.get_public_booking_page_status('qa-artist') AS s")).rows[0].s,
    );
    assert.equal(freeStatus.available, false);
    assert.equal(freeStatus.reason, "inactive");
    const freeSlots = await asAnon(
      async () =>
        (
          await db.query("SELECT * FROM public.get_available_booking_slots('qa-artist',$1,$2)", [
            artistService,
            date,
          ])
        ).rows,
    );
    assert.deepEqual(freeSlots, []);
    await asAnon(() =>
      assert.rejects(
        db.query("SELECT public.create_public_booking('qa-artist',$1,$2,'10:00','Guest','9876543210')", [
          artistService,
          date,
        ]),
        /not accepting online bookings/,
      ),
    );
  });

  await t.test("checkout activation, first charge, renewals and duplicate events are idempotent", async () => {
    await expireTrial(otherArtist);
    const before = await entitlement(otherArtist);
    assert.equal(before.plan, "free");

    await asService(() =>
      db.query("SELECT public.billing_record_checkout($1,'solo_monthly','cf_sub_1','cfid_1','sess_1',39900)", [
        otherArtist,
      ]),
    );
    let sub = (await db.query("SELECT * FROM public.subscriptions WHERE user_id=$1", [otherArtist])).rows[0];
    assert.equal(sub.status, "pending");
    assert.equal(sub.plan_id, "solo_monthly");
    assert.equal((await entitlement(otherArtist)).plan, "free");

    const statusPayload = {
      data: {
        subscription_details: {
          subscription_id: "cf_sub_1",
          cf_subscription_id: "cfid_1",
          subscription_status: "ACTIVE",
          next_schedule_date: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        },
      },
      event_time: new Date().toISOString(),
      type: "SUBSCRIPTION_STATUS_CHANGED",
    };
    const first = await webhook("evt-1", "SUBSCRIPTION_STATUS_CHANGED", statusPayload);
    assert.equal(first.duplicate, false);
    assert.equal(first.result.activated, true);
    const dup = await webhook("evt-1", "SUBSCRIPTION_STATUS_CHANGED", statusPayload);
    assert.equal(dup.duplicate, true);

    let e = await entitlement(otherArtist);
    assert.equal(e.plan, "solo");
    assert.equal(e.has_solo_access, true);
    assert.equal(e.charges_applied, 0);
    sub = (await db.query("SELECT * FROM public.subscriptions WHERE user_id=$1", [otherArtist])).rows[0];
    const initialEnd = new Date(sub.current_period_end).getTime();
    assert.ok(initialEnd > Date.now() + 29 * 24 * 3600 * 1000);

    // Mandate AUTH success is not a periodic charge.
    await webhook("evt-auth", "SUBSCRIPTION_PAYMENT_SUCCESS", {
      data: {
        subscription_id: "cf_sub_1",
        cf_subscription_id: "cfid_1",
        payment_id: "pay_auth",
        payment_type: "AUTH",
        payment_amount: 1,
        payment_status: "SUCCESS",
        authorization_details: {
          authorization_status: "ACTIVE",
          payment_id: "pay_auth",
        },
        subscription_details: {
          subscription_id: "cf_sub_1",
          cf_subscription_id: "cfid_1",
          subscription_status: "ACTIVE",
        },
      },
      event_time: new Date(Date.now() + 1000).toISOString(),
      type: "SUBSCRIPTION_PAYMENT_SUCCESS",
    });
    e = await entitlement(otherArtist);
    assert.equal(e.charges_applied, 0);
    assert.equal(e.plan, "solo");

    // First periodic charge pays the current period (aligns to next schedule, no double extension).
    const alignedEnd = new Date(initialEnd + 24 * 3600 * 1000).toISOString();
    await webhook("evt-charge-1", "SUBSCRIPTION_PAYMENT_SUCCESS", {
      data: {
        subscription_id: "cf_sub_1",
        cf_subscription_id: "cfid_1",
        payment_id: "pay_1",
        payment_type: "CHARGE",
        payment_amount: 399,
        payment_status: "SUCCESS",
        subscription_details: {
          subscription_id: "cf_sub_1",
          cf_subscription_id: "cfid_1",
          subscription_status: "ACTIVE",
          next_schedule_date: alignedEnd,
        },
      },
      event_time: new Date(Date.now() + 2000).toISOString(),
      type: "SUBSCRIPTION_PAYMENT_SUCCESS",
    });
    e = await entitlement(otherArtist);
    assert.equal(e.charges_applied, 1);
    sub = (await db.query("SELECT * FROM public.subscriptions WHERE user_id=$1", [otherArtist])).rows[0];
    assert.equal(new Date(sub.current_period_end).getTime(), new Date(alignedEnd).getTime());

    // Same payment id under a different event key is still ignored.
    const duplicateCharge = await webhook("evt-charge-1-retry", "SUBSCRIPTION_PAYMENT_SUCCESS", {
      data: {
        subscription_id: "cf_sub_1",
        cf_subscription_id: "cfid_1",
        payment_id: "pay_1",
        payment_type: "CHARGE",
        payment_amount: 399,
        payment_status: "SUCCESS",
      },
      event_time: new Date(Date.now() + 2500).toISOString(),
      type: "SUBSCRIPTION_PAYMENT_SUCCESS",
    });
    assert.equal(duplicateCharge.result.duplicate, true);
    e = await entitlement(otherArtist);
    assert.equal(e.charges_applied, 1);

    // Renewal extends the period.
    const renewalEnd = new Date(new Date(alignedEnd).getTime() + 30 * 24 * 3600 * 1000).toISOString();
    await webhook("evt-charge-2", "SUBSCRIPTION_PAYMENT_SUCCESS", {
      data: {
        subscription_id: "cf_sub_1",
        cf_subscription_id: "cfid_1",
        payment_id: "pay_2",
        payment_type: "CHARGE",
        payment_amount: 399,
        payment_status: "SUCCESS",
        subscription_details: {
          subscription_id: "cf_sub_1",
          cf_subscription_id: "cfid_1",
          subscription_status: "ACTIVE",
          next_schedule_date: renewalEnd,
        },
      },
      event_time: new Date(Date.now() + 3000).toISOString(),
      type: "SUBSCRIPTION_PAYMENT_SUCCESS",
    });
    e = await entitlement(otherArtist);
    assert.equal(e.charges_applied, 2);
    assert.equal(new Date(e.current_period_end).getTime(), new Date(renewalEnd).getTime());

    // A renewal failure puts the subscription on hold but keeps access until period end.
    await webhook("evt-fail-1", "SUBSCRIPTION_PAYMENT_FAILED", {
      data: {
        subscription_id: "cf_sub_1",
        cf_subscription_id: "cfid_1",
        payment_id: "pay_fail",
        payment_type: "CHARGE",
        payment_amount: 399,
        payment_status: "FAILED",
        failure_details: { failure_reason: "INSUFFICIENT_FUNDS" },
      },
      event_time: new Date(Date.now() + 4000).toISOString(),
      type: "SUBSCRIPTION_PAYMENT_FAILED",
    });
    e = await entitlement(otherArtist);
    assert.equal(e.status, "on_hold");
    assert.equal(e.plan, "solo");
    assert.equal(e.last_payment_error, "INSUFFICIENT_FUNDS");

    // Retry success restores active status and extends.
    const retryEnd = new Date(new Date(renewalEnd).getTime() + 30 * 24 * 3600 * 1000).toISOString();
    await webhook("evt-charge-3", "SUBSCRIPTION_PAYMENT_SUCCESS", {
      data: {
        subscription_id: "cf_sub_1",
        cf_subscription_id: "cfid_1",
        payment_id: "pay_3",
        payment_type: "CHARGE",
        payment_amount: 399,
        payment_status: "SUCCESS",
        subscription_details: {
          subscription_id: "cf_sub_1",
          cf_subscription_id: "cfid_1",
          subscription_status: "ACTIVE",
          next_schedule_date: retryEnd,
        },
      },
      event_time: new Date(Date.now() + 5000).toISOString(),
      type: "SUBSCRIPTION_PAYMENT_SUCCESS",
    });
    e = await entitlement(otherArtist);
    assert.equal(e.status, "active");
    assert.equal(e.charges_applied, 3);
    assert.equal(new Date(e.current_period_end).getTime(), new Date(retryEnd).getTime());

    // Another checkout is blocked while a paid period is active.
    await asService(() =>
      assert.rejects(
        db.query("SELECT public.billing_record_checkout($1,'solo_yearly','cf_sub_2','cfid_2','sess_2',399900)", [
          otherArtist,
        ]),
        /active subscription already exists/,
      ),
    );
  });

  await t.test("Solo unlocks unlimited bookings, public page, advance tracking and WhatsApp", async () => {
    await asUser(artist, async () => {
      await db.query(
        `UPDATE public.profiles SET slug='qa-artist' WHERE id=$1`,
        [artist],
      );
    });
    await asService(() =>
      db.query("SELECT public.billing_record_checkout($1,'solo_yearly','cf_sub_y','cfid_y','sess_y',399900)", [
        artist,
      ]),
    );
    await webhook("evt-y-1", "SUBSCRIPTION_STATUS_CHANGED", {
      data: {
        subscription_details: {
          subscription_id: "cf_sub_y",
          cf_subscription_id: "cfid_y",
          subscription_status: "ACTIVE",
          next_schedule_date: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        },
      },
      event_time: new Date().toISOString(),
      type: "SUBSCRIPTION_STATUS_CHANGED",
    });
    const e = await entitlement(artist);
    assert.equal(e.plan, "solo");
    assert.equal(e.paid_plan_id, "solo_yearly");
    assert.equal(e.booking_limit, null);

    // The free cap no longer stops a 6th booking and advance tracking works.
    await asUser(artist, async () => {
      await insertBooking(artist, artistService, 6, { advance: 200 });
      await db.query("INSERT INTO public.payments(user_id, booking_id, amount, kind) VALUES($1, (SELECT id FROM public.bookings WHERE user_id=$1 LIMIT 1), 200, 'advance')", [artist]);
      await db.query("SELECT public.set_whatsapp_reminders(true)");
    });
    // Public page is back and an anonymous booking is accepted.
    const soloStatus = await asAnon(
      async () => (await db.query("SELECT public.get_public_booking_page_status('qa-artist') AS s")).rows[0].s,
    );
    assert.equal(soloStatus.available, true);
    const soloSlots = await asAnon(
      async () =>
        (
          await db.query("SELECT * FROM public.get_available_booking_slots('qa-artist',$1,$2)", [
            artistService,
            date,
          ])
        ).rows,
    );
    assert.ok(soloSlots.length > 0);
    await asAnon(async () => {
      const created = (
        await db.query(
          "SELECT public.create_public_booking('qa-artist',$1,$2,'10:00','Online Guest','9876543210') AS id",
          [artistService, date],
        )
      ).rows[0].id;
      assert.ok(created);
    });
  });

  await t.test("cancellation keeps access until period end, then returns to Free", async () => {
    await webhook("evt-cancel", "SUBSCRIPTION_STATUS_CHANGED", {
      data: {
        subscription_details: {
          subscription_id: "cf_sub_1",
          cf_subscription_id: "cfid_1",
          subscription_status: "CUSTOMER_CANCELLED",
          next_schedule_date: null,
        },
      },
      event_time: new Date(Date.now() + 6000).toISOString(),
      type: "SUBSCRIPTION_STATUS_CHANGED",
    });
    let e = await entitlement(otherArtist);
    assert.equal(e.status, "cancelled");
    assert.equal(e.cancel_at_period_end, true);
    assert.equal(e.plan, "solo");
    assert.equal(e.has_solo_access, true);

    const order = (await db.query("SELECT status FROM public.billing_orders WHERE cashfree_subscription_id='cf_sub_1'")).rows[0];
    assert.equal(order.status, "cancelled");

    // Simulate the paid period ending.
    await db.query("UPDATE public.subscriptions SET current_period_end = now() - interval '1 minute' WHERE user_id=$1", [otherArtist]);
    e = await entitlement(otherArtist);
    assert.equal(e.plan, "free");
    assert.equal(e.has_solo_access, false);
    assert.equal(e.booking_limit, 5);

    // A fresh checkout is possible after the old paid period has ended.
    await asService(() =>
      db.query("SELECT public.billing_record_checkout($1,'solo_monthly','cf_sub_3','cfid_3','sess_3',39900)", [
        otherArtist,
      ]),
    );
    const row = (await db.query("SELECT status, cashfree_subscription_id FROM public.subscriptions WHERE user_id=$1", [otherArtist])).rows[0];
    assert.equal(row.status, "pending");
    assert.equal(row.cashfree_subscription_id, "cf_sub_3");
  });

  await t.test("first periodic charge failure before any successful charge removes Solo access", async () => {
    await asService(() =>
      db.query("SELECT public.billing_record_checkout($1,'solo_monthly','cf_sub_4','cfid_4','sess_4',39900)", [
        otherArtist,
      ]),
    );
    await webhook("evt-4-activate", "SUBSCRIPTION_STATUS_CHANGED", {
      data: {
        subscription_details: {
          subscription_id: "cf_sub_4",
          cf_subscription_id: "cfid_4",
          subscription_status: "ACTIVE",
          next_schedule_date: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        },
      },
      event_time: new Date().toISOString(),
      type: "SUBSCRIPTION_STATUS_CHANGED",
    });
    assert.equal((await entitlement(otherArtist)).plan, "solo");

    await webhook("evt-4-fail", "SUBSCRIPTION_PAYMENT_FAILED", {
      data: {
        subscription_id: "cf_sub_4",
        cf_subscription_id: "cfid_4",
        payment_id: "pay_4_fail",
        payment_type: "CHARGE",
        payment_amount: 399,
        payment_status: "FAILED",
        failure_details: { failure_reason: "INSUFFICIENT_FUNDS" },
      },
      event_time: new Date(Date.now() + 1000).toISOString(),
      type: "SUBSCRIPTION_PAYMENT_FAILED",
    });
    const e = await entitlement(otherArtist);
    assert.equal(e.status, "on_hold");
    assert.equal(e.charges_applied, 0);
    assert.equal(e.plan, "free");
    assert.equal(e.has_solo_access, false);
  });

  await t.test("admin complimentary access changes entitlement without changing Cashfree billing", async () => {
    const adminId = "f8756a63-fc3e-47a4-96de-6cbe19f60cea";
    const chiragId = "76ac5db8-7993-4191-9dcc-470e208e2c44";
    await db.query("INSERT INTO auth.users(id) VALUES ($1), ($2)", [adminId, chiragId]);
    for (const file of [
      "20261225090000_bookease_admin_access.sql",
      "20261225120000_admin_operations.sql",
    ]) {
      await db.exec(await readFile(new URL("supabase/migrations/" + file, root), "utf8"));
    }
    await expireTrial(newUser);
    assert.equal((await entitlement(newUser)).plan, "free");
    await assert.rejects(
      asService(() =>
        db.query("select public.admin_manage_artist($1,$2,'grant_solo',$3::jsonb)", [
          newUser, newUser, JSON.stringify({ days: 7, reason: "Unauthorized grant" }),
        ])
      ),
      /admin_only/,
    );
    await assert.rejects(
      asUser(newUser, () =>
        db.query("select public.admin_manage_artist($1,$2,'grant_solo',$3::jsonb)", [
          adminId, newUser, JSON.stringify({ days: 7, reason: "Support adjustment" }),
        ])
      ),
      /permission denied/,
    );
    await asService(() =>
      db.query("select public.admin_manage_artist($1,$2,'grant_solo',$3::jsonb)", [
        adminId, newUser, JSON.stringify({ days: 7, reason: "Support adjustment" }),
      ])
    );
    let e = await entitlement(newUser);
    assert.equal(e.plan, "solo");
    assert.equal(e.is_complimentary, true);
    assert.equal(e.has_billing_subscription, false);
    await asService(() =>
      db.query("select public.admin_manage_artist($1,$2,'revoke_solo',$3::jsonb)", [
        adminId, newUser, JSON.stringify({ reason: "Support adjustment ended" }),
      ])
    );
    e = await entitlement(newUser);
    assert.equal(e.plan, "free");
    assert.equal(e.is_complimentary, false);
    await asService(() =>
      db.query("select public.admin_manage_artist($1,$2,'city',$3::jsonb)", [
        adminId, newUser, JSON.stringify({ value: "Pune" }),
      ])
    );
    await asService(() =>
      db.query("select public.admin_manage_artist($1,$2,'add_note',$3::jsonb)", [
        adminId, newUser, JSON.stringify({ body: "Support follow-up" }),
      ])
    );
    assert.equal((await db.query("select city from public.profiles where id=$1", [newUser])).rows[0].city, "Pune");
    assert.equal((await db.query("select body from public.admin_artist_notes where artist_id=$1", [newUser])).rows[0].body, "Support follow-up");
    const audit = await db.query("select action from public.admin_activity order by created_at");
    assert.deepEqual(audit.rows.map((r) => r.action), ["grant_solo", "revoke_solo", "city", "add_note"]);
  });

  await t.test("operator isolation, support, and limited Solo codes", async () => {
    const admin = "f8756a63-fc3e-47a4-96de-6cbe19f60cea";
    await db.exec("alter table auth.users add column last_sign_in_at timestamptz, add column email text");
    await db.exec(await readFile(new URL("supabase/migrations/20261224220500_whatsapp_all_flows.sql", root), "utf8"));
    await db.exec(await readFile(new URL("supabase/migrations/20261226120000_operator_console.sql", root), "utf8"));
    const call = (id, sql) => asUser(id, () => db.query("select public." + sql + " as result"));
    await assert.rejects(call(newUser, "operator_console()"), /Admin only/);
    await call(newUser,"studio_tools('ticket','Example request')");
    const result=(await call(admin,"operator_console()")).rows[0].result;
    assert.equal(result.cases[0].body,"Example request");
    assert.equal((await call(artist,"studio_tools()")).rows[0].result.tickets,null);
    await call(admin,`operator_console('coupon','{"value":"DEMO","days":5,"cap":1,"expires":"2099-01-01"}')`);
    await call(newUser,"studio_tools('redeem','demo')");
    assert.equal((await entitlement(newUser)).is_complimentary,true);
    await assert.rejects(call(artist,"studio_tools('redeem','demo')"),/exhausted/);
    const adminAction=(op,args)=>asUser(admin,()=>db.query("select public.operator_console($1,$2)",[op,JSON.stringify(args)]));
    await assert.rejects(adminAction("pause",{artist:admin,value:"true"}),/Cannot pause/);
    await assert.rejects(adminAction("delete_artist",{artist:admin,value:"admin@example.com"}),/Protected/);
    const empty="10000000-0000-0000-0000-000000000099";
    await db.query("insert into auth.users(id,email) values($1,'empty@example.com')",[empty]);
    await adminAction("delete_artist",{artist:empty,value:"empty@example.com"});
    assert.equal((await db.query("select id from auth.users where id=$1",[empty])).rows.length,0);
    await adminAction("price",{plan:"solo_monthly",value:"499",previous:39900});
    await assert.rejects(adminAction("price",{plan:"solo_monthly",value:"299",previous:39900}),/Refresh/);
    await adminAction("reminders",{artist:newUser,value:"false"});
    await adminAction("trial",{artist:newUser,value:"3"});
    const booking=(await db.query("insert into public.bookings(user_id,service_name,client_name,booking_date,booking_time,amount,advance_paid,status) values ($1,'Test','Example',current_date+70,'10:00',100,0,'pending') returning id,updated_at::text",[newUser])).rows[0];
    await assert.rejects(adminAction("cancel",{...booking,artist:artist}),/Booking changed/);
    await adminAction("move",{...booking,artist:newUser,value:"2099-01-01 12:00"});
    const moved=(await db.query("select id,updated_at::text from public.bookings where id=$1",[booking.id])).rows[0];
    await adminAction("cancel",{...moved,artist:newUser});
    await assert.rejects(adminAction("delete_bookings",{artist:newUser,ids:[booking.id,artist],value:"DELETE 2"}),/Selection changed/);
    await adminAction("delete_bookings",{artist:newUser,ids:[booking.id],value:"DELETE 1"});
  });
  await db.close();
});
