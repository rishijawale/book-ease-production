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
    const sql = await readFile(new URL("../supabase/migrations/20261225090000_bookease_admin_access.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql);
    const admins = await db.query("select count(*)::int as count from public.platform_admins");
    assert.equal(admins.rows[0].count, 2);
    const security = await db.query("select relrowsecurity from pg_class where oid='public.platform_admins'::regclass");
    assert.equal(security.rows[0].relrowsecurity, true);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from public.platform_admins"), /permission denied/);
    await db.exec("reset role; set role service_role");
    const serviceRead = await db.query("select count(*)::int as count from public.platform_admins");
    assert.equal(serviceRead.rows[0].count, 2);
  } finally {
    await db.close();
  }
});
