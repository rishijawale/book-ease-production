import { Link } from "@tanstack/react-router";
import { AlertTriangle, Sparkles } from "lucide-react";
import { useEntitlements } from "@/hooks/use-entitlements";
import { formatIstDate, trialRemainingLabel } from "@/lib/billing";

export function PlanBanner() {
  const { data: ent } = useEntitlements();
  if (!ent) return null;

  if (ent.plan === "trial") {
    const remaining = trialRemainingLabel(ent.trial_ends_at);
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-soft">
        <p className="min-w-0">
          <span className="font-semibold">2-day free trial</span>
          {remaining ? ` · ${remaining}` : ""}
          <span className="text-muted-foreground">
            {" "}
            — full Solo access. No mandate needed during trial.
          </span>
        </p>
        <Link
          to="/pricing"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground"
        >
          <Sparkles className="h-3.5 w-3.5" /> Choose Solo
        </Link>
      </div>
    );
  }

  if (!ent.has_solo_access) {
    const used = ent.bookings_used_this_month ?? 0;
    const limit = ent.booking_limit ?? 5;
    const remaining = ent.bookings_remaining ?? Math.max(0, limit - used);
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-soft">
        <p className="min-w-0">
          <span className="font-semibold">Free plan</span>
          <span className="text-muted-foreground">
            {" "}
            · {remaining} of {limit} new bookings left this month.
          </span>
        </p>
        <Link
          to="/pricing"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground"
        >
          <Sparkles className="h-3.5 w-3.5" /> Upgrade to Solo
        </Link>
      </div>
    );
  }

  if (ent.cancel_at_period_end) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-soft">
        <p className="min-w-0">
          <span className="font-semibold">Solo cancelled</span>
          <span className="text-muted-foreground">
            {" "}
            · Solo access remains until {formatIstDate(ent.current_period_end)}. You will not be
            charged again.
          </span>
        </p>
        <Link to="/settings" className="shrink-0 text-xs font-medium text-primary underline">
          Billing settings
        </Link>
      </div>
    );
  }

  const failureRecent =
    ent.last_payment_failure_at &&
    (!ent.last_payment_at ||
      Date.parse(ent.last_payment_failure_at) >= Date.parse(ent.last_payment_at));
  if (ent.status === "on_hold" || failureRecent) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        <p className="flex min-w-0 items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <span className="font-semibold">Payment issue with your Solo subscription.</span>{" "}
            {ent.last_payment_error ? `${ent.last_payment_error}. ` : ""}
            Solo access remains until {formatIstDate(ent.current_period_end)}.
          </span>
        </p>
        <Link to="/settings" className="shrink-0 text-xs font-medium text-primary underline">
          Billing settings
        </Link>
      </div>
    );
  }

  return null;
}
