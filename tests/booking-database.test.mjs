import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const artist = "10000000-0000-0000-0000-000000000001";
const otherArtist = "10000000-0000-0000-0000-000000000002";
const service = "20000000-0000-0000-0000-000000000001";
const otherService = "20000000-0000-0000-0000-000000000002";
const extraService = "20000000-0000-0000-0000-000000000003";
const legacyIds = ["30000000-0000-0000-0000-000000000001", "30000000-0000-0000-0000-000000000002"];
let date;
const root = new URL("../", import.meta.url);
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
      ('${service}','${artist}','Bridal',1000,60), ('${otherService}','${otherArtist}','Other artist',2000,60);
    INSERT INTO public.bookings(id,user_id,service_id,service_name,client_name,client_phone,booking_date,booking_time)
    VALUES ('${legacyIds[0]}','${artist}','${service}','Bridal','Legacy A','0000000000','2000-01-01','10:00'),
           ('${legacyIds[1]}','${artist}','${service}','Bridal','Legacy B','0000000000','2000-01-01','10:00');`);
  await db.exec(
    await readFile(
      new URL("drizzle/migrations/0000_protect_private_artist_profiles.sql", root),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL("drizzle/migrations/0001_secure_booking_availability.sql", root),
      "utf8",
    ),
  );
  for (const file of [
    "0004_multi_service_bookings.sql",
    "0005_owner_booking_services.sql",
    "0006_keep_entered_booking_duration.sql",
  ])
    await db.exec(await readFile(new URL("drizzle/migrations/" + file, root), "utf8"));
  await db.exec(`INSERT INTO public.services(id,user_id,name,price_inr,duration_minutes) VALUES
    ('${extraService}','${artist}','Mehendi',501,30)`);
  date = (
    await db.query(
      `SELECT ((clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + 10)::text AS day`,
    )
  ).rows[0].day;
}
async function rpc(time, options = {}) {
  return db.query(`SELECT public.create_public_booking($1,$2,$3,$4,$5,$6,$7,$8,$9) AS id`, [
    options.slug ?? "qa-artist",
    options.service ?? service,
    options.date ?? date,
    time,
    options.name ?? "QA Client",
    options.phone ?? "+91 98765 43210",
    options.email ?? null,
    options.venue ?? null,
    options.notes ?? null,
  ]);
}
async function slots() {
  return (
    await db.query("SELECT * FROM public.get_available_booking_slots($1,$2,$3)", [
      "qa-artist",
      service,
      date,
    ])
  ).rows;
}

// One DB instance and sequential subtests preserve a realistic lifecycle without touching cloud data.
test("secure booking database lifecycle", async (t) => {
  await setup();
  await t.test(
    "migration preserves existing conflicting legacy bookings and snapshots durations",
    async () => {
      const rows = (await db.query("SELECT id,duration_minutes FROM public.bookings ORDER BY id"))
        .rows;
      assert.equal(rows.length, 2);
      assert.equal(rows[0].duration_minutes, 60);
    },
  );
  await t.test("public availability contains only slot_time and fits working hours", async () => {
    const result = await slots();
    assert.equal(result[0].slot_time, "09:00");
    assert.equal(result.at(-1).slot_time, "19:00");
    assert.deepEqual(Object.keys(result[0]), ["slot_time"]);
  });
  let booked;
  await t.test(
    "anonymous RPC creates trusted values and a linked client without direct insert permission",
    async () => {
      await db.exec("SET ROLE anon");
      try {
        booked = (await rpc("10:00")).rows[0].id;
        await assert.rejects(
          db.query(
            `INSERT INTO public.bookings(user_id,service_name,client_name,booking_date) VALUES($1,'Forged','Bad',$2)`,
            [artist, date],
          ),
          /permission denied/,
        );
        await assert.rejects(db.query("SELECT * FROM public.bookings"), /permission denied/);
      } finally {
        await db.exec("RESET ROLE");
      }
      const b = (await db.query("SELECT * FROM public.bookings WHERE id=$1", [booked])).rows[0];
      assert.equal(Number(b.amount), 1000);
      assert.equal(Number(b.advance_paid), 0);
      assert.equal(b.status, "pending");
      assert.equal(b.source, "online");
      assert.equal(b.duration_minutes, 60);
      assert.equal(b.client_phone, "9876543210");
      assert.ok(b.client_id);
    },
  );
  await t.test(
    "overlapping and duplicate requests fail, adjacent appointments succeed",
    async () => {
      await assert.rejects(rpc("10:00"), /unavailable/);
      await assert.rejects(rpc("10:30"), /unavailable/);
      await rpc("11:00");
      const result = await slots();
      assert.ok(!result.some((s) => s.slot_time === "10:30"));
    },
  );
  await t.test(
    "direct artist API cannot bypass conflicts or foreign service ownership",
    async () => {
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [artist]);
      await db.exec("SET ROLE authenticated");
      try {
        await assert.rejects(
          db.query(
            `INSERT INTO public.bookings(user_id,service_id,service_name,client_name,booking_date,booking_time,amount) VALUES($1,$2,'Bridal','QA',$3,'10:15',1000)`,
            [artist, service, date],
          ),
          /overlap/,
        );
        await assert.rejects(
          db.query(
            `INSERT INTO public.bookings(user_id,service_id,service_name,client_name,booking_date,booking_time,amount) VALUES($1,$2,'Other','QA',$3,'13:00',1)`,
            [artist, otherService, date],
          ),
          /does not belong/,
        );
      } finally {
        await db.exec("RESET ROLE");
      }
    },
  );
  await t.test(
    "cancellation releases a slot and reconfirmation checks conflicts again",
    async () => {
      await db.query("UPDATE public.bookings SET status='cancelled' WHERE id=$1", [booked]);
      assert.ok((await slots()).some((s) => s.slot_time === "10:00"));
      await rpc("10:00");
      await assert.rejects(
        db.query("UPDATE public.bookings SET status='confirmed' WHERE id=$1", [booked]),
        /overlap/,
      );
    },
  );
  await t.test("service duration edits never change existing booking snapshots", async () => {
    await db.query("UPDATE public.services SET duration_minutes=120 WHERE id=$1", [service]);
    assert.equal(
      (await db.query("SELECT duration_minutes FROM public.bookings WHERE id=$1", [booked])).rows[0]
        .duration_minutes,
      60,
    );
    assert.equal((await slots()).at(-1).slot_time, "18:00");
    await assert.rejects(rpc("18:30"), /unavailable/);
  });
  await t.test(
    "public API rejects closed days, past dates, malformed times and contacts",
    async () => {
      for (const [time, options] of [
        ["13:00", { phone: "0000000000" }],
        ["13:00", { email: "invalid" }],
        ["13:00", { name: " " }],
        ["13:00", { date: "2000-01-01" }],
        ["25:00", {}],
        ["13:15", {}],
        ["13:00", { service: otherService }],
      ])
        await assert.rejects(rpc(time, options));
      await db.query("UPDATE public.profiles SET available_days='{}' WHERE id=$1", [artist]);
      assert.deepEqual(await slots(), []);
      await assert.rejects(rpc("13:00"), /unavailable/);
      await db.query(
        "UPDATE public.profiles SET available_days=ARRAY['mon','tue','wed','thu','fri','sat','sun'] WHERE id=$1",
        [artist],
      );
    },
  );
  await t.test(
    "artists cannot modify another artist booking; settings reject invalid hours",
    async () => {
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [otherArtist]);
      await db.exec("SET ROLE authenticated");
      try {
        assert.equal(
          (
            await db.query(
              "UPDATE public.bookings SET notes='foreign edit' WHERE id=$1 RETURNING id",
              [booked],
            )
          ).rows.length,
          0,
        );
      } finally {
        await db.exec("RESET ROLE");
      }
      await assert.rejects(
        db.query(
          `UPDATE public.profiles SET working_hours='{"start":"20:00","end":"09:00"}' WHERE id=$1`,
          [artist],
        ),
        /Closing time/,
      );
    },
  );
  await t.test(
    "legacy appointments can be cancelled without validating old invalid phone or past date",
    async () => {
      await db.query("UPDATE public.bookings SET notes='Reviewed',status='cancelled' WHERE id=$1", [
        legacyIds[0],
      ]);
      assert.equal(
        (await db.query("SELECT status FROM public.bookings WHERE id=$1", [legacyIds[0]])).rows[0]
          .status,
        "cancelled",
      );
    },
  );
  await t.test(
    "repeatable-read writes are rejected instead of using stale availability",
    async () => {
      await db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ");
      try {
        await assert.rejects(rpc("15:00"), /READ COMMITTED/);
      } finally {
        await db.exec("ROLLBACK");
      }
    },
  );
  await t.test("competing requests accept exactly one reservation", async () => {
    const results = await Promise.allSettled([rpc("17:00"), rpc("17:00")]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  });
  let multi;
  await t.test(
    "one request stores several services, priced by the backend with a 50% advance due",
    async () => {
      await db.query("UPDATE public.services SET duration_minutes=60 WHERE id=$1", [service]);
      const multiDate = (await db.query(`SELECT ($1::date + 1)::text AS day`, [date])).rows[0].day;
      const call = (ids, time = "09:00") =>
        db.query(
          `SELECT public.create_public_booking_for_services('qa-artist',$1::uuid[],$2,$3,'Multi Client','9876543210') AS r`,
          [ids, multiDate, time],
        );
      await db.exec("SET ROLE anon");
      let result;
      try {
        result = (await call([service, extraService])).rows[0].r;
        await assert.rejects(call([service, otherService], "12:00"), /no longer available/);
        await assert.rejects(call([service, service], "12:00"), /different services/);
        await assert.rejects(call([], "12:00"), /different services/);
        await assert.rejects(
          db.query("SELECT * FROM public.booking_services"),
          /permission denied/,
        );
      } finally {
        await db.exec("RESET ROLE");
      }
      multi = result.booking_id;
      assert.equal(Number(result.total), 1501);
      assert.equal(Number(result.advance_due), 750.5);
      assert.equal(Number(result.balance_after_advance), 750.5);
      assert.deepEqual(
        result.services.map((s) => [s.name, Number(s.price)]),
        [
          ["Bridal", 1000],
          ["Mehendi", 501],
        ],
      );
      const b = (await db.query("SELECT * FROM public.bookings WHERE id=$1", [multi])).rows[0];
      assert.equal(b.service_name, "Bridal + Mehendi");
      assert.equal(Number(b.amount), 1501);
      assert.equal(Number(b.advance_paid), 0);
      assert.equal(b.status, "pending");
      assert.equal(b.duration_minutes, 90);
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int AS n FROM public.bookings WHERE client_name='Multi Client'",
          )
        ).rows[0].n,
        1,
      );
      // The combined 90 minutes blocks 09:00-10:30 for any other request.
      const free = (
        await db.query(
          "SELECT slot_time FROM public.get_available_booking_slots_for_services('qa-artist',$1::uuid[],$2)",
          [[extraService], multiDate],
        )
      ).rows.map((r) => r.slot_time);
      assert.ok(!free.includes("10:00"));
      assert.ok(free.includes("10:30"));
    },
  );
  await t.test(
    "only the owning artist can change a booking's services; kept lines keep their booked price",
    async () => {
      await db.query("UPDATE public.services SET price_inr=1200 WHERE id=$1", [service]);
      const lines = async () =>
        (
          await db.query(
            "SELECT service_name, price_inr::int AS price FROM public.booking_services WHERE booking_id=$1 ORDER BY position",
            [multi],
          )
        ).rows;
      const set = (ids) =>
        db.query("SELECT public.set_booking_services($1,$2::uuid[])", [multi, ids]);
      await db.exec("SET ROLE anon");
      try {
        await assert.rejects(set([service]), /permission denied/);
      } finally {
        await db.exec("RESET ROLE");
      }
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [otherArtist]);
      await db.exec("SET ROLE authenticated");
      try {
        await assert.rejects(set([otherService]), /Booking not found/);
      } finally {
        await db.exec("RESET ROLE");
      }
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [artist]);
      await db.exec("SET ROLE authenticated");
      try {
        await assert.rejects(set([service, otherService]), /not on your menu/);
        await set([service]);
        assert.deepEqual(await lines(), [{ service_name: "Bridal", price: 1000 }]);
        await set([extraService, service]);
        assert.deepEqual(await lines(), [
          { service_name: "Mehendi", price: 501 },
          { service_name: "Bridal", price: 1000 },
        ]);
        // Changing the first service while entering the combined length keeps that length.
        const updated = (
          await db.query(
            "UPDATE public.bookings SET service_id=$2, duration_minutes=90 WHERE id=$1 RETURNING duration_minutes",
            [multi, extraService],
          )
        ).rows[0];
        assert.equal(updated.duration_minutes, 90);
      } finally {
        await db.exec("RESET ROLE");
      }
    },
  );
  await db.close();
});

