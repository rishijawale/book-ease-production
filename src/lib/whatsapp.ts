import { formatDate, formatTime, inr } from "./format";

export type BookingLike = {
  client_name: string;
  client_phone?: string | null;
  service_name: string;
  booking_date: string;
  booking_time?: string | null;
  venue?: string | null;
  amount?: number | string | null;
  advance_paid?: number | string | null;
};

export type ProfileLike = {
  business_name?: string | null;
  owner_name?: string | null;
  upi_id?: string | null;
};

const remaining = (b: BookingLike) =>
  Math.max(0, Number(b.amount ?? 0) - Number(b.advance_paid ?? 0));

export const waConfirmation = (b: BookingLike, p: ProfileLike) =>
  `Hi ${b.client_name}! ✨\n\nYour booking with ${p.business_name ?? "us"} is confirmed.\n\n• Service: ${b.service_name}\n• Date: ${formatDate(b.booking_date)}${b.booking_time ? " at " + formatTime(b.booking_time) : ""}${b.venue ? "\n• Venue: " + b.venue : ""}\n• Total: ${inr(b.amount)}\n• Advance received: ${inr(b.advance_paid)}\n• Balance due: ${inr(remaining(b))}\n\nCan't wait to make you look stunning!\n— ${p.owner_name ?? p.business_name ?? ""}`;

export const waReminder = (b: BookingLike, p: ProfileLike) =>
  `Hi ${b.client_name}! Just a gentle reminder about your ${b.service_name} appointment on ${formatDate(b.booking_date)}${b.booking_time ? " at " + formatTime(b.booking_time) : ""}.${b.venue ? "\nVenue: " + b.venue : ""}\n\nLet me know if anything changes.\n— ${p.owner_name ?? p.business_name ?? ""}`;

export const waThankYou = (b: BookingLike, p: ProfileLike) =>
  `Thank you so much, ${b.client_name}! 💕 It was wonderful working with you for your ${b.service_name}.\n\nA quick review or a photo tag on Instagram would mean the world.\n— ${p.owner_name ?? p.business_name ?? ""}`;

export const waPaymentReminder = (b: BookingLike, p: ProfileLike) =>
  `Hi ${b.client_name}, hope you're well!\n\nA quick reminder: balance of ${inr(remaining(b))} is pending for your ${b.service_name} on ${formatDate(b.booking_date)}.${p.upi_id ? "\nUPI: " + p.upi_id : ""}\n\nThanks!\n— ${p.owner_name ?? p.business_name ?? ""}`;

export const waLink = (phone: string | null | undefined, message: string) => {
  const digits = (phone ?? "").replace(/\D/g, "");
  const p = digits.length === 10 ? "91" + digits : digits;
  return `https://wa.me/${p}?text=${encodeURIComponent(message)}`;
};
