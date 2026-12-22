export type BookingMessageKind = "confirm" | "reminder" | "payment" | "thanks";
export const bookingMessageLabels: Record<BookingMessageKind, string> = {
  confirm: "Send confirmation",
  reminder: "Send reminder",
  payment: "Payment reminder",
  thanks: "Thank you",
};
