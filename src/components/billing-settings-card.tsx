import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useEntitlements } from "@/hooks/use-entitlements";
import {
  billingErrorMessage,
  billingRequest,
  formatIstDate,
  formatIstDateTime,
  planLabel,
  trialRemainingLabel,
  type CancelResponse,
  type SyncResponse,
} from "@/lib/billing";

export function BillingSettingsCard() {
  const qc = useQueryClient();
  const { data: ent, isError, refetch } = useEntitlements();
  const [busy, setBusy] = useState<"cancel" | "sync" | null>(null);

  const refresh = async () => {
    if (busy) return;
    setBusy("sync");
    try {
      const result = await billingRequest<SyncResponse>("sync");
      await qc.invalidateQueries({ queryKey: ["entitlement"] });
      if (result.message) toast.info(result.message);
      else toast.success("Billing status refreshed");
    } catch (error) {
      toast.error(billingErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!ent || busy) return;
    const until = formatIstDate(ent.current_period_end);
    if (
      !window.confirm(
        `Cancel your Solo subscription? You will keep Solo access until ${until || "the end of your billing period"} and will not be charged again.`,
      )
    ) {
      return;
    }
    setBusy("cancel");
    try {
      await billingRequest<CancelResponse>("cancel");
      await qc.invalidateQueries({ queryKey: ["entitlement"] });
      toast.success("Subscription cancelled. Solo remains active until the end of your period.");
    } catch (error) {
      toast.error(billingErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="studio-paper settings-section mt-6 p-5 sm:p-7">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h2 className="font-display text-2xl">Billing</h2>
        {ent?.has_billing_subscription && (
          <Button variant="outline" size="sm" onClick={refresh} disabled={busy !== null}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${busy === "sync" ? "animate-spin" : ""}`} />
            Refresh status
          </Button>
        )}
      </div>

      {isError && !ent ? (
        <div role="alert" className="text-sm text-destructive">
          Could not load your billing details.{" "}
          <button type="button" className="underline" onClick={() => refetch()}>
            Try again
          </button>
        </div>
      ) : !ent ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading billing details…
        </p>
      ) : (
        <div className="space-y-4 text-sm">
          {ent.status === "pending" && ent.has_billing_subscription && (
            <div className="rounded-xl border border-border bg-muted/50 p-4">
              <p className="font-medium">Cashfree mandate setup is pending</p>
              <p className="mt-1 text-muted-foreground">
                Complete the Cashfree checkout to activate{" "}
                {planLabel(ent.plan_id) || "your Solo plan"}. Until then your account stays on{" "}
                {ent.plan === "trial" ? "the free trial" : "the Free plan"}.
              </p>
              <Button asChild size="sm" className="mt-3">
                <Link to="/pricing">Continue to payment</Link>
              </Button>
            </div>
          )}

          {ent.plan === "trial" && (
            <div className="rounded-xl border border-border bg-muted/40 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                  Free trial
                </span>
                {ent.trial_ends_at && (
                  <span className="text-xs text-muted-foreground">
                    {trialRemainingLabel(ent.trial_ends_at)}
                  </span>
                )}
              </div>
              <p className="mt-2 font-medium">2-day free trial — full Solo access</p>
              <p className="mt-1 text-muted-foreground">
                Trial ends {formatIstDateTime(ent.trial_ends_at)} IST. No mandate or payment was
                taken at signup. Choose Solo before or after the trial to keep unlimited bookings,
                your public booking page, advance tracking, WhatsApp reminders and CSV export.
              </p>
              <Button asChild className="mt-3 bg-gradient-primary text-primary-foreground">
                <Link to="/pricing">
                  <Sparkles className="mr-1.5 h-4 w-4" /> Choose Solo
                </Link>
              </Button>
            </div>
          )}

          {ent.plan === "solo" && (
            <div className="rounded-xl border border-border bg-muted/40 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Solo active
                </span>
                <span className="font-medium">{planLabel(ent.paid_plan_id) || "Solo"}</span>
              </div>
              {ent.cancel_at_period_end ? (
                <p className="mt-2">
                  Cancelled. Solo access remains until{" "}
                  <b>{formatIstDateTime(ent.current_period_end)} IST</b>. You will not be charged
                  again, and your account moves to the Free plan after that date.
                </p>
              ) : (
                <>
                  <p className="mt-2">
                    {ent.charges_applied >= 1 ? "Current period ends" : "Solo access until"}{" "}
                    <b>{formatIstDateTime(ent.current_period_end)} IST</b>.
                    {ent.next_charge_at && (
                      <>
                        {" "}
                        Next scheduled debit: {formatIstDateTime(ent.next_charge_at)} IST.
                      </>
                    )}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    Renews automatically through Cashfree until cancelled. Cancel anytime and keep
                    Solo until the end of the current period.
                  </p>
                </>
              )}
              {(ent.status === "on_hold" ||
                ent.last_payment_failure_at ||
                ent.last_payment_error) && (
                <p className="mt-2 rounded-lg bg-amber-50 p-3 text-amber-950">
                  {ent.last_payment_error || "The last payment could not be collected."}
                  {ent.last_payment_failure_at
                    ? ` (${formatIstDateTime(ent.last_payment_failure_at)} IST)`
                    : ""}
                  . Solo access remains until {formatIstDate(ent.current_period_end)}.
                </p>
              )}
              {!ent.cancel_at_period_end && (
                <Button
                  variant="outline"
                  className="mt-3"
                  onClick={cancel}
                  disabled={busy !== null}
                >
                  {busy === "cancel" ? "Cancelling…" : "Cancel subscription"}
                </Button>
              )}
            </div>
          )}

          {ent.plan === "free" && (
            <div className="rounded-xl border border-border bg-muted/40 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  Free plan
                </span>
              </div>
              <p className="mt-2 font-medium">
                {ent.bookings_remaining ?? Math.max(0, 5 - ent.bookings_used_this_month)} of{" "}
                {ent.booking_limit ?? 5} new bookings left this month
              </p>
              <p className="mt-1 text-muted-foreground">
                Includes 5 new bookings per calendar month, your appointment calendar and client
                directory. Upgrade to Solo for unlimited bookings and every Solo feature.
              </p>
              <Button asChild className="mt-3 bg-gradient-primary text-primary-foreground">
                <Link to="/pricing">
                  <Sparkles className="mr-1.5 h-4 w-4" /> Upgrade to Solo
                </Link>
              </Button>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Payments are processed by Cashfree. Solo Monthly is ₹399 every 30 days and Solo Yearly
            is ₹3,999 per year. The free trial is available once per account and requires no
            mandate. Manage or cancel your mandate from this page.
          </p>
        </div>
      )}
    </Card>
  );
}
