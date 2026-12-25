import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useEntitlements } from "@/hooks/use-entitlements";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { currentUserId } from "@/lib/current-user";
import { bookingBalance, paymentTotal } from "@/lib/booking-rules";
import { formatDate, formatTime, inr } from "@/lib/format";

type PaymentBooking = Pick<
  Tables<"bookings">,
  | "id"
  | "amount"
  | "advance_paid"
  | "status"
  | "client_name"
  | "service_name"
  | "booking_date"
  | "booking_time"
>;

export function PaymentDialog({ booking, close }: { booking: PaymentBooking; close: () => void }) {
  const qc = useQueryClient();
  const { data: entitlement } = useEntitlements();
  const canUseSolo = entitlement ? entitlement.has_solo_access : true;
  const [input, change] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const due = bookingBalance(booking);
  const total = paymentTotal(booking, input);
  async function save() {
    if (saving || total === null) return;
    setSaving(true);
    try {
      const user = await currentUserId();
      // Only apply this installment to the exact balance shown in the dialog.
      const { data, error } = await supabase
        .from("bookings")
        .update({ advance_paid: total })
        .eq("user_id", user)
        .eq("id", booking.id)
        .eq("amount", booking.amount)
        .eq("advance_paid", booking.advance_paid)
        .eq("status", booking.status)
        .select("id,advance_paid")
        .maybeSingle();
      if (error) throw error;
      if (!data || Number(data.advance_paid) !== total) {
        setError(
          "The booking changed or the amount could not be verified. Close and reopen to check the latest balance.",
        );
        return;
      }
      toast.success(
        "Payment recorded. Remaining balance " +
          inr(bookingBalance({ ...booking, advance_paid: total })),
      );
      close();
    } catch {
      setError("Could not confirm this payment. Check the saved balance before trying again.");
    } finally {
      await qc.invalidateQueries({
        predicate: (q) =>
          ["dashboard-stats", "payments-bookings", "bookings", "calendar"].includes(
            String(q.queryKey[0]),
          ),
      });
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !saving) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>
            {booking.client_name} · {booking.service_name} · {formatDate(booking.booking_date)}{" "}
            {formatTime(booking.booking_time)}
          </DialogDescription>
        </DialogHeader>
        {!canUseSolo ? (
          <div className="space-y-4 text-sm">
            <p>
              Advance and balance tracking, including recording new payments, is available on Solo.
            </p>
            <Button asChild className="w-full bg-gradient-primary text-primary-foreground">
              <Link to="/pricing" onClick={close}>
                Upgrade to Solo
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Paid <b className="text-foreground">{inr(booking.advance_paid)}</b> · Pending{" "}
              <b className="text-foreground">{inr(due)}</b>
            </p>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!error) void save();
              }}
            >
              <label htmlFor="new-payment" className="text-sm font-medium">
                New payment received (₹)
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="new-payment"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  max={due}
                  required
                  disabled={saving || !!error}
                  value={input}
                  onChange={(e) => change(e.target.value)}
                />
                <Button
                  type="button"
                  disabled={saving || !!error}
                  variant="outline"
                  onClick={() => change(String(due))}
                  className="shrink-0"
                >
                  Full balance
                </Button>
              </div>
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : (
                <p aria-live="polite" className="text-xs text-muted-foreground">
                  {total !== null
                    ? "Remaining after payment " +
                      inr(bookingBalance({ ...booking, advance_paid: total }))
                    : input
                      ? "Enter a positive amount up to " + inr(due)
                      : "Enter only the new amount received."}
                </p>
              )}
              <Button
                disabled={saving || total === null || !!error}
                className="bg-gradient-primary text-primary-foreground"
              >
                {saving ? "Saving…" : "Record payment"}
              </Button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
