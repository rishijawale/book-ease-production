import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("platform admin migration grants only service-role reads", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users(id) values
        ('f8756a63-fc3e-47a4-96de-6cbe19f60cea'),
        ('76ac5db8-7993-4191-9dcc-470e208e2c44');
    `);
    const sql = await readFile(
      new URL("../supabase/migrations/20261225090000_bookease_admin_access.sql", import.meta.url),
      "utf8",
    );
    await db.exec(sql);
    await db.exec(sql);
    const admins = await db.query("select count(*)::int as count from public.platform_admins");
    assert.equal(admins.rows[0].count, 2);
    const security = await db.query(
      "select relrowsecurity from pg_class where oid='public.platform_admins'::regclass",
    );
    assert.equal(security.rows[0].relrowsecurity, true);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from public.platform_admins"), /permission denied/);
    await db.exec("reset role; set role service_role");
    const serviceRead = await db.query("select count(*)::int as count from public.platform_admins");
    assert.equal(serviceRead.rows[0].count, 2);
    await db.exec("reset role");
    const singleAdmin = await readFile(
      new URL("../supabase/migrations/20261226091000_single_platform_admin.sql", import.meta.url),
      "utf8",
    );
    await db.exec(singleAdmin);
    await db.exec(singleAdmin);
    const finalAdmins = await db.query("select user_id::text from public.platform_admins");
    assert.deepEqual(
      finalAdmins.rows.map((row) => row.user_id),
      ["f8756a63-fc3e-47a4-96de-6cbe19f60cea"],
    );
    const owner = finalAdmins.rows[0].user_id;
    const artist = "76ac5db8-7993-4191-9dcc-470e208e2c44";
    await db.exec(`
      alter table auth.users add email text, add email_confirmed_at timestamptz,
        add banned_until timestamptz, add deleted_at timestamptz;
      update auth.users set email=id::text||'@example.org';
      create table public.profiles(id uuid primary key, owner_name text, phone text);
      create table public.admin_activity(actor_id uuid,artist_id uuid,action text,details jsonb);
      create function auth.uid() returns uuid language sql as
        $$select current_setting('test.actor')::uuid$$;
    `);
    await db.exec(
      await readFile(
        new URL("../supabase/migrations/20261230120000_account_roles.sql", import.meta.url),
        "utf8",
      ),
    );
    const switchTo = (id) => db.exec(`reset role; set test.actor='${id}'; set role authenticated;`);
    const change = (id, role) =>
      db.query("select public.account_roles(target_id=>$1,new_role=>$2)", [id, role]);
    await db.exec("set role anon");
    await assert.rejects(db.query("select public.account_roles()"), /permission denied/);
    await switchTo(artist);
    await assert.rejects(change(artist, "Admin"), /Admin only/);
    await switchTo(owner);
    await assert.rejects(change(owner, "Artist"), /Protected admin/);
    await assert.rejects(change(artist, "Admin"), /verified/);
    await db.exec("reset role; update auth.users set email_confirmed_at=now()");
    await switchTo(owner);
    await change(artist, "Admin");
    await assert.rejects(change(artist, "Admin"), /already changed/);
    await switchTo(artist);
    assert.equal((await db.query("select public.account_roles() as x")).rows[0].x.canManage, false);
    await assert.rejects(change(owner, "Artist"), /Only the protected/);
    await switchTo(owner);
    await change(artist, "Artist");
    await switchTo(artist);
    await assert.rejects(db.query("select public.account_roles()"), /Admin only/);
    await db.exec("reset role");
    await assert.rejects(db.query("delete from public.platform_admins"), /foreign key/);
    await assert.rejects(db.query("delete from auth.users where id=$1", [owner]), /foreign key/);
    assert.equal((await db.query("select * from public.admin_activity")).rows.length, 2);
  } finally {
    await db.close();
  }
});

test("artist contacts are readable by the service role only", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key, email varchar, phone varchar);
      create table public.profiles(id uuid primary key, phone text);
      insert into auth.users values
        ('f8756a63-fc3e-47a4-96de-6cbe19f60cea', 'artist@example.com', '+919999999999');
      insert into public.profiles values
        ('f8756a63-fc3e-47a4-96de-6cbe19f60cea', '+918888888888');
      grant usage on schema public to anon, authenticated, service_role;
    `);
    const sql = await readFile(
      new URL("../supabase/migrations/20261226090000_admin_artist_contacts.sql", import.meta.url),
      "utf8",
    );
    await db.exec(sql);
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("select * from public.admin_artist_contacts()"),
      /permission denied/,
    );
    await db.exec("reset role; set role service_role");
    const contacts = await db.query("select email, phone from public.admin_artist_contacts()");
    assert.deepEqual(contacts.rows, [{ email: "artist@example.com", phone: "+918888888888" }]);
  } finally {
    await db.close();
  }
});
