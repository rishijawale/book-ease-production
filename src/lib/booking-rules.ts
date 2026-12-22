import { z } from "zod";

/** Calendar dates are local date-only values, never UTC timestamps. */
export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function artistDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function bookingError(error: unknown, fallback = "Could not save the booking. Try again.") {
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    if (
      error.message.includes("overlap") ||
      error.message.includes("unavailable") ||
      error.message.includes("conflict")
    )
      return "That time is no longer available. Choose another slot.";
    return error.message;
  }
  return fallback;
}

export function normalizePhone(value: string) {
  const digits = value.replace(/[\s()+-]/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
}

export const optionalPhone = z
  .string()
  .trim()
  .transform(normalizePhone)
  .refine(
    (value) => !value || /^[6-9]\d{9}$/.test(value),
    "Enter a valid 10-digit Indian mobile number (optionally with +91).",
  );
export const optionalEmail = z
  .string()
  .trim()
  .refine(
    (value) => !value || z.string().email().safeParse(value).success,
    "Enter a valid email address.",
  );
const dateOnly = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return !Number.isNaN(date.getTime()) && localDateKey(date) === value;
}, "Choose a valid booking date.");
const money = z
  .string()
  .trim()
  .min(1, "Enter an amount.")
  .transform(Number)
  .refine(
    (value) =>
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 99999999.99 &&
      Math.abs(value * 100 - Math.round(value * 100)) < 0.00001,
    "Enter a non-negative amount with at most two decimal places.",
  );

export const clientFields = z.object({
  name: z.string().trim().min(1, "Enter the client's name.").max(200),
  phone: optionalPhone,
  email: optionalEmail,
});

export const bookingFields = z
  .object({
    client_name: z.string().trim().min(1, "Enter the client's name.").max(200),
    client_phone: optionalPhone,
    client_email: optionalEmail,
    booking_date: dateOnly,
    booking_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid booking time."),
    amount: money,
    advance_paid: money,
  })
  .refine((value) => value.advance_paid <= value.amount, {
    message: "Advance paid cannot exceed the booking amount.",
    path: ["advance_paid"],
  });

export const publicBookingFields = z
  .object({
    client_name: z.string().trim().min(1, "Enter your name.").max(200),
    client_phone: optionalPhone.refine((value) => !!value, "Enter your mobile number."),
    client_email: optionalEmail,
    booking_date: dateOnly.refine(
      (value) => value >= artistDateKey(),
      "Choose today or a future date.",
    ),
    booking_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid booking time."),
  })
  .refine(
    (value) =>
      new Date(`${value.booking_date}T${value.booking_time}:00+05:30`).getTime() > Date.now(),
    {
      message: "Choose a future appointment time.",
      path: ["booking_time"],
    },
  );

export const serviceFields = z.object({
  name: z.string().trim().min(1, "Enter a service name.").max(200),
  price_inr: z
    .string()
    .trim()
    .min(1)
    .transform(Number)
    .refine(
      (value) => Number.isSafeInteger(value) && value >= 0 && value <= 99999999,
      "Enter a non-negative whole-rupee price.",
    ),
  duration_minutes: z
    .string()
    .trim()
    .min(1)
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 15 && value <= 1440,
      "Duration must be between 15 and 1440 minutes.",
    ),
});

export type BookingAmounts = {
  amount: number | string;
  advance_paid: number | string;
  status: string;
};
export function bookingBalance(booking: BookingAmounts) {
  if (booking.status === "cancelled") return 0;
  return Math.round(Math.max(0, Number(booking.amount) - Number(booking.advance_paid)) * 100) / 100;
}
export function paymentTotal(booking: BookingAmounts, input: string) {
  const payment = money.safeParse(input);
  if (!payment.success || !/^\d+(?:\.\d{1,2})?$/.test(input.trim())) return null;
  const cents = Math.round(payment.data * 100);
  if (cents <= 0 || cents > Math.round(bookingBalance(booking) * 100)) return null;
  return (Math.round(Number(booking.advance_paid) * 100) + cents) / 100;
}

export function bookingTotals(bookings: BookingAmounts[]) {
  return bookings.reduce(
    (totals, booking) => {
      if (booking.status === "completed") totals.revenue += Number(booking.amount);
      totals.advance += Number(booking.advance_paid);
      // Completing the service does not mean its unpaid balance was received.
      totals.pending += bookingBalance(booking);
      return totals;
    },
    { revenue: 0, advance: 0, pending: 0 },
  );
}

/** The advance is always exactly half of the booking total; the rest is the remaining balance. */
export function advanceSplit(total: number | string) {
  const cents = Math.max(0, Math.round(Number(total) * 100)) || 0;
  const advance = Math.round(cents / 2);
  return { total: cents / 100, advance: advance / 100, balance: (cents - advance) / 100 };
}

/** Payments are only ever recorded by the artist, so this reflects verified money. */
export function advanceStatus(booking: BookingAmounts) {
  const paid = Math.round(Number(booking.advance_paid) * 100);
  const total = Math.round(Number(booking.amount) * 100);
  if (paid <= 0) return "Advance not paid";
  if (paid >= total) return "Fully paid";
  if (paid < Math.round(advanceSplit(booking.amount).advance * 100)) return "Advance part paid";
  return "Advance paid";
}

/** Standard UPI payment link that any UPI app can open or scan as a QR code. */
export function upiPaymentLink(
  upiId: string | null | undefined,
  payee: string | null | undefined,
  amount: number,
  note: string,
) {
  const id = (upiId ?? "").trim();
  if (!/^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$/.test(id)) return null;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const params = [
    `pa=${id}`,
    `pn=${encodeURIComponent((payee ?? "").trim() || id)}`,
    `am=${amount.toFixed(2)}`,
    "cu=INR",
    `tn=${encodeURIComponent(note)}`,
  ];
  return `upi://pay?${params.join("&")}`;
}

export type ServiceLine = { name: string; price: number | string; duration: number };
/** One booking can hold several services: its name, amount and length are their combined values. */
export function serviceSelection(lines: ServiceLine[]) {
  return {
    service_name: lines
      .map((line) => line.name)
      .join(" + ")
      .slice(0, 200),
    amount: Math.round(lines.reduce((sum, line) => sum + Number(line.price) * 100, 0)) / 100,
    duration_minutes: lines.reduce((sum, line) => sum + line.duration, 0),
  };
}

