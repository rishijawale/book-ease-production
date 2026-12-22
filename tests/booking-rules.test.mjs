import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  bookingFields,
  publicBookingFields,
  clientFields,
  serviceFields,
  bookingBalance,
  bookingTotals,
  paymentTotal,
  localDateKey,
  advanceSplit,
  advanceStatus,
  serviceSelection,
  upiPaymentLink,
} from "../src/lib/booking-rules.ts";

const valid = {
  client_name: "Test Client",
  client_phone: "9876543210",
  client_email: "",
  booking_date: "2027-01-20",
  booking_time: "10:00",
  amount: "1000",
  advance_paid: "250",
};

test("normalizes Indian mobile formats without accepting dummy numbers", () => {
  assert.equal(
    bookingFields.parse({ ...valid, client_phone: "+91 98765-43210" }).client_phone,
    "9876543210",
  );
  for (const phone of ["0000000000", "123", "98765432101", "98765abc10"])
    assert.equal(bookingFields.safeParse({ ...valid, client_phone: phone }).success, false);
  assert.equal(bookingFields.safeParse({ ...valid, client_phone: "" }).success, true);
  assert.equal(publicBookingFields.safeParse({ ...valid, client_phone: "" }).success, false);
});

test("rejects whitespace names, malformed emails, impossible dates and times", () => {
  for (const invalid of [
    { client_name: "  " },
    { client_email: "bad@email" },
    { booking_date: "2027-02-30" },
    { booking_date: "" },
    { booking_time: "25:00" },
  ]) {
    assert.equal(bookingFields.safeParse({ ...valid, ...invalid }).success, false);
  }
});

test("rejects negative, nonnumeric and excessive advances; preserves decimal amounts", () => {
  for (const invalid of [
    { amount: "-1" },
    { amount: "" },
    { amount: "NaN" },
    { amount: "Infinity" },
    { amount: "2.005" },
    { advance_paid: "-1" },
    { advance_paid: "1001" },
  ])
    assert.equal(bookingFields.safeParse({ ...valid, ...invalid }).success, false);
  assert.equal(bookingFields.parse({ ...valid, amount: "1000.50" }).amount, 1000.5);
});

test("public requests reject past dates and allow a future appointment", () => {
  assert.equal(
    publicBookingFields.safeParse({ ...valid, booking_date: "2000-01-01" }).success,
    false,
  );
  const future = new Date();
  future.setDate(future.getDate() + 10);
  assert.equal(
    publicBookingFields.safeParse({ ...valid, booking_date: localDateKey(future) }).success,
    true,
  );
});

test("service prices and durations cannot silently fall back to defaults", () => {
  for (const invalid of [
    { price_inr: "-1" },
    { price_inr: "10.5" },
    { duration_minutes: "0" },
    { duration_minutes: "15.5" },
    { duration_minutes: "1441" },
    { name: "  " },
  ])
    assert.equal(
      serviceFields.safeParse({
        name: "Makeup",
        price_inr: "1000",
        duration_minutes: "60",
        ...invalid,
      }).success,
      false,
    );
});

test("client editing validates the same contact rules as booking", () => {
  assert.deepEqual(clientFields.parse({ name: "  Bride  ", phone: "+91 9876543210", email: " " }), {
    name: "Bride",
    phone: "9876543210",
    email: "",
  });
});

test("successive payments reduce the outstanding total until fully paid", () => {
  const row = { status: "completed", amount: 5000, advance_paid: 1500 };
  row.advance_paid = paymentTotal(row, "1500");
  assert.equal(bookingTotals([row]).pending, 2000);
  row.advance_paid = paymentTotal(row, "2000");
  assert.equal(bookingTotals([row]).pending, 0);
  assert.equal(paymentTotal(row, "1"), null);
});

test("payments respect paise, cancellation and the remaining balance", () => {
  const row = { status: "confirmed", amount: 10.3, advance_paid: 10.1 };
  for (const input of ["", "0", "-1", "0.001", "0.21", "abc"]) {
    assert.equal(paymentTotal(row, input), null);
  }
  assert.equal(paymentTotal(row, "0.20"), 10.3);
  assert.equal(paymentTotal({ ...row, status: "cancelled" }, "0.20"), null);
});

test("completion does not forgive an unpaid balance, cancellation does not create debt", () => {
  const rows = [
    { amount: 1000, advance_paid: 250, status: "confirmed" },
    { amount: 2000, advance_paid: 1500, status: "completed" },
    { amount: 3000, advance_paid: 100, status: "cancelled" },
  ];
  assert.equal(bookingBalance(rows[1]), 500);
  assert.equal(bookingBalance(rows[2]), 0);
  assert.deepEqual(bookingTotals(rows), { revenue: 2000, advance: 1850, pending: 1250 });
  assert.equal(
    bookingBalance({ amount: "100.30", advance_paid: "0.20", status: "pending" }),
    100.1,
  );
  assert.equal(bookingBalance({ amount: 10, advance_paid: 20, status: "pending" }), 0);
});

test("local calendar dates remain correct across India, UTC and western time zones", () => {
  const moduleUrl = new URL("../src/lib/booking-rules.ts", import.meta.url).href;
  const code = `import { localDateKey } from ${JSON.stringify(moduleUrl)}; process.stdout.write([localDateKey(new Date(2027, 0, 1)),localDateKey(new Date(2027, 0, 31)),localDateKey(new Date(2027, 1, 1))].join(','));`;
  for (const TZ of ["Asia/Kolkata", "UTC", "America/Los_Angeles"]) {
    assert.equal(
      execFileSync(process.execPath, ["--input-type=module", "-e", code], {
        env: { ...process.env, TZ },
        encoding: "utf8",
      }),
      "2027-01-01,2027-01-31,2027-02-01",
    );
  }
});

test("several services in one booking add up to one total, name and length", () => {
  assert.deepEqual(
    serviceSelection([
      { name: "Bridal Makeup", price: 15000, duration: 180 },
      { name: "Mehendi", price: "2500.50", duration: 90 },
    ]),
    { service_name: "Bridal Makeup + Mehendi", amount: 17500.5, duration_minutes: 270 },
  );
});

test("advance is exactly 50% of the total and the rest is the remaining balance", () => {
  assert.deepEqual(advanceSplit(17500), { total: 17500, advance: 8750, balance: 8750 });
  assert.deepEqual(advanceSplit("999"), { total: 999, advance: 499.5, balance: 499.5 });
});

test("advance status only reflects money the artist recorded", () => {
  const booking = { amount: 1000, status: "pending" };
  assert.equal(advanceStatus({ ...booking, advance_paid: 0 }), "Advance not paid");
  assert.equal(advanceStatus({ ...booking, advance_paid: 200 }), "Advance part paid");
  assert.equal(advanceStatus({ ...booking, advance_paid: 500 }), "Advance paid");
  assert.equal(advanceStatus({ ...booking, advance_paid: 1000 }), "Fully paid");
});

test("UPI QR link carries the artist's UPI ID and the exact advance; none without a UPI ID", () => {
  assert.equal(
    upiPaymentLink("artist@okaxis", "Glow Studio", 8750, "Advance"),
    "upi://pay?pa=artist@okaxis&pn=Glow%20Studio&am=8750.00&cu=INR&tn=Advance",
  );
  assert.equal(upiPaymentLink("", "Glow Studio", 8750, "Advance"), null);
  assert.equal(upiPaymentLink(null, "Glow Studio", 8750, "Advance"), null);
  assert.equal(upiPaymentLink("artist@okaxis", "Glow Studio", 0, "Advance"), null);
});

