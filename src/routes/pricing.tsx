import { canonical } from "@/lib/canonical";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Flower2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useProfile } from "@/hooks/use-profile";
import { useEntitlements } from "@/hooks/use-entitlements";
import { LegalLinks } from "@/components/legal-links";
import { BUSINESS_CATEGORY, OWNER_NAME } from "@/components/legal-page";
import {
  BillingError,
  PLAN_PRICES,
  billingErrorMessage,
  billingRequest,
  openCashfreeCheckout,
  paidCheckoutAvailable,
  planLabel,
  trialRemainingLabel,
  type CheckoutResponse,
  type PlanId,
} from "@/lib/billing";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    links: canonical("/pricing"),
    meta: [
      { title: "Pricing — BookEase" },
      {
        name: "description",
        content: "Try BookEase Solo free, then choose monthly or annual billing.",
      },
      { property: "og:title", content: "Pricing — BookEase" },
      {
        property: "og:description",
        content: "BookEase Solo monthly or annual plans with recurring payments via Cashfree.",
      },
    ],
  }),
  component: Pricing,
});

const freeFeatures = [
  "5 new bookings per calendar month",
  "Appointment calendar",
  "Client directory",
];

const soloFeatures = [
  "Everything in Free",
  "Unlimited bookings",
  "Public booking page",
  "Advance and balance tracking",
  "WhatsApp reminders",
  "CSV export",
];

import { usePlanPrices } from "@/hooks/use-plan-prices";
function Pricing() {
  const prices = usePlanPrices();
  const [annual, setAnnual] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: account, isPending: accountPending } = useProfile();
  const { data: ent } = useEntitlements();
  const { data: checkoutAvailable = false } = useQuery({
    queryKey: ["paid-checkout-available"],
    queryFn: paidCheckoutAvailable,
    staleTime: 60_000,
  });
  const [checkoutPlan, setCheckoutPlan] = useState<PlanId | null>(null);
  const planId: PlanId = annual ? "solo_yearly" : "solo_monthly";
  const price = PLAN_PRICES[planId];
  const signedIn = !!account?.user;
  const onboarded = !!account?.profile?.onboarded;
  const soloActive = ent?.plan === "solo";
  const checkoutBlocked =
    signedIn && onboarded && !soloActive && (!checkoutAvailable || !prices.data);

  const subscribe = async () => {
    if (accountPending || checkoutPlan || checkoutBlocked) return;
    if (!signedIn) {
      navigate({ to: "/auth", search: { mode: "signup" } });
      return;
    }
    if (!onboarded) {
      navigate({ to: "/onboarding" });
      return;
    }
    if (soloActive) {
      navigate({ to: "/settings" });
      return;
    }
    setCheckoutPlan(planId);
    try {
      const current = await prices.refetch();
      if (current.error || !current.data || current.data[planId] !== prices.data?.[planId])
        return toast.error("Please review the latest price before continuing.");
      const response = await billingRequest<CheckoutResponse>("subscribe", { plan_id: planId });
      await openCashfreeCheckout(response.subs_session_id, response.cashfree_mode);
    } catch (error) {
      if (error instanceof BillingError && error.code === "subscription_active") {
        await qc.invalidateQueries({ queryKey: ["entitlement"] });
        toast.error(error.message);
        navigate({ to: "/settings" });
      } else {
        toast.error(billingErrorMessage(error));
      }
    } finally {
      setCheckoutPlan(null);
    }
  };

  const soloButtonLabel = () => {
    if (accountPending) return "Loading…";
    if (!signedIn) return "Start 2-day free trial";
    if (!onboarded) return "Finish setup";
    if (soloActive) return "Manage Solo billing";
    if (checkoutBlocked) return "Paid plans temporarily unavailable";
    if (checkoutPlan === planId) return "Opening Cashfree…";
    if (ent?.status === "pending") return "Continue to payment";
    return annual ? "Get Solo Yearly" : "Get Solo Monthly";
  };

  const statusLine = (() => {
    if (!signedIn || !ent) return null;
    if (ent.plan === "solo") {
      return `You're on ${planLabel(ent.paid_plan_id) || "Solo"}.`;
    }
    if (ent.plan === "trial") {
      const remaining = trialRemainingLabel(ent.trial_ends_at);
      return `You're on your 2-day free trial${remaining ? ` · ${remaining}` : ""}.`;
    }
    const remaining = ent.bookings_remaining ?? Math.max(0, 5 - ent.bookings_used_this_month);
    return `You're on the Free plan · ${remaining} of ${ent.booking_limit ?? 5} new bookings left this month.`;
  })();

  return (
    <div className="studio-public min-h-screen bg-gradient-hero">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6">
        <Link to="/" className="flex items-center gap-2 font-display text-2xl">
          <span className="grid size-8 place-items-center text-foreground">
            <Flower2 className="size-8" />
          </span>
          BookEase
        </Link>
        <div className="flex items-center gap-4 text-sm">
          {signedIn ? (
            <Link to={onboarded ? "/dashboard" : "/onboarding"} className="hover:underline">
              {onboarded ? "Dashboard" : "Finish setup"}
            </Link>
          ) : (
            <>
              <Link to="/auth" className="hover:underline">
                Sign in
              </Link>
              <Link to="/" className="flex items-center gap-2 hover:underline">
                <ArrowLeft className="size-4" />
                Home
              </Link>
            </>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pt-8 pb-16 sm:pt-14">
        <div className="text-center">
          <div className="mx-auto mb-4 inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-card px-3.5 py-1.5 text-xs font-medium text-primary shadow-soft">
            <Sparkles className="h-3.5 w-3.5" /> 2-day free trial · no mandate needed to start
          </div>
          <h1 className="text-5xl font-normal tracking-tight sm:text-6xl">
            Simple plans for your studio
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Every account starts with a 2-day free trial and full Solo access. Subscribe when you're
            ready — or continue on the limited Free plan after your trial ends.
          </p>
          {statusLine && (
            <p className="mx-auto mt-4 max-w-xl rounded-full border border-border bg-card/80 px-4 py-2 text-xs font-medium text-foreground">
              {statusLine}
            </p>
          )}
          <div
            role="group"
            aria-label="Billing period"
            className="mt-7 inline-flex rounded-full border bg-muted p-1"
          >
            {["Monthly", "Yearly"].map((label, index) => (
              <button
                key={label}
                type="button"
                aria-pressed={annual === (index === 1)}
                onClick={() => setAnnual(index === 1)}
                className="rounded-full px-5 py-2 text-sm font-medium transition-colors aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Solo Monthly {prices.data?.solo_monthly} every 30 days · Solo Yearly{" "}
            {prices.data?.solo_yearly}
          </p>
        </div>

        <div className="mt-9 grid gap-4 md:grid-cols-2" aria-live="polite">
          <article className="plan-entry rounded-2xl border bg-card p-6 text-card-foreground shadow-soft lg:p-8">
            <h2 className="text-3xl font-normal">Free</h2>
            <p className="mt-1 text-sm opacity-80">After your trial or subscription ends</p>
            <p className="my-7 flex flex-wrap items-baseline gap-2">
              <span className="text-4xl font-semibold tracking-tight">₹0</span>
              <span className="text-sm opacity-80">forever</span>
            </p>
            <ul className="space-y-3 border-t border-current/20 pt-6 text-sm">
              {freeFeatures.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {feature}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-xs text-muted-foreground">
              A limited plan to keep your calendar and client directory. New bookings reset on the
              1st of each month (IST).
            </p>
            <div className="mt-5">
              {accountPending ? (
                <Button variant="outline" className="w-full" disabled>
                  Loading…
                </Button>
              ) : signedIn ? (
                <Button asChild variant="outline" className="w-full">
                  <Link to={onboarded ? "/dashboard" : "/onboarding"}>
                    {onboarded ? "Open dashboard" : "Finish setup"}
                  </Link>
                </Button>
              ) : (
                <Button asChild variant="outline" className="w-full">
                  <Link to="/auth" search={{ mode: "signup" }}>
                    Start 2-day free trial
                  </Link>
                </Button>
              )}
            </div>
          </article>

          <article className="plan-entry bridal-plan rounded-2xl border border-primary bg-primary p-6 text-primary-foreground shadow-soft lg:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-3xl font-normal">Solo</h2>
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold tracking-wide">
                2-DAY FREE TRIAL INCLUDED
              </span>
            </div>
            <p className="mt-1 text-sm opacity-80">For a full bridal season</p>
            <p className="my-7 flex flex-wrap items-baseline gap-2">
              <span className="text-4xl font-semibold tracking-tight">
                {prices.data?.[planId] ?? (prices.isError ? "Price unavailable" : "…")}
              </span>
              <span className="text-sm opacity-80">/ {price.cadence}</span>
            </p>
            <p className="-mt-5 mb-5 text-xs opacity-80">
              {annual
                ? "Billed once a year · renews automatically"
                : "Renews automatically every 30 days"}
            </p>
            <ul className="space-y-3 border-t border-current/20 pt-6 text-sm">
              {soloFeatures.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {feature}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-xs opacity-80">
              Your 2-day free trial starts at signup with no mandate. When you subscribe, Cashfree
              sets up a secure auto-pay mandate (UPI Autopay, card or eNACH) and your first debit
              happens after authorisation — usually 1–4 business days.
            </p>
            <div className="mt-5">
              <Button
                onClick={subscribe}
                disabled={accountPending || checkoutPlan !== null || checkoutBlocked}
                className="w-full bg-white text-primary hover:bg-white/90"
              >
                {soloButtonLabel()}
              </Button>
            </div>
            {!checkoutAvailable && (
              <p className="mt-3 text-xs opacity-90">
                Paid subscriptions are being set up. The Free plan and 2-day trial remain available.
              </p>
            )}
          </article>
        </div>

        <section className="mt-10 grid gap-4 rounded-2xl border border-border bg-card/70 p-6 text-sm sm:grid-cols-3">
          <div>
            <h2 className="font-display text-xl">1. Try everything free</h2>
            <p className="mt-1.5 text-muted-foreground">
              Your 2-day trial starts automatically at signup with full Solo access. No card details
              or mandate are needed during the trial.
            </p>
          </div>
          <div>
            <h2 className="font-display text-xl">2. Subscribe when ready</h2>
            <p className="mt-1.5 text-muted-foreground">
              Choose Monthly or Yearly. Cashfree authorises a secure mandate, then bills
              automatically at the end of each period.
            </p>
          </div>
          <div>
            <h2 className="font-display text-xl">3. Manage in Settings</h2>
            <p className="mt-1.5 text-muted-foreground">
              View your plan, renewal date and payment status in Settings → Billing. Solo renews
              automatically through Cashfree. If your trial ends without subscribing, you move to
              the Free plan.
            </p>
          </div>
        </section>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          All prices are in Indian Rupees (INR). Applicable taxes, if any, are shown before
          checkout — no hidden fees. BookEase ({BUSINESS_CATEGORY}) provides instant digital
          software access for independent makeup and mehendi artists in India. Payments are
          processed securely by Cashfree. The 2-day free trial is available once per account.
        </p>
      </main>
      <footer className="border-t border-border/70">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground">
          <span>
            © {new Date().getFullYear()} BookEase · Owned &amp; operated by {OWNER_NAME}
          </span>
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
