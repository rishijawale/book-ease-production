import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Check, Flower2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useProfile } from "@/hooks/use-profile";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Subscription pricing — BookEase" },
      {
        name: "description",
        content: "Compare sample BookEase plans for independent makeup and mehendi artists.",
      },
    ],
  }),
  component: Pricing,
});

const plans = [
  {
    name: "Free",
    monthly: 0,
    description: "For your first few clients",
    features: ["5 bookings per month", "Appointment calendar", "Client directory"],
  },
  {
    name: "Solo",
    monthly: 299,
    description: "For a full bridal season",
    features: [
      "Everything in Free",
      "Unlimited bookings",
      "Public booking page",
      "Advance and balance tracking",
    ],
  },
  {
    name: "Studio",
    monthly: 599,
    description: "For artists working together",
    features: [
      "Everything in Solo",
      "Up to 5 team members",
      "Shared team calendar",
      "Priority support",
    ],
  },
];

function Pricing() {
  const [annual, setAnnual] = useState(false);
  const { data: account } = useProfile();
  return (
    <div className="studio-public min-h-screen bg-gradient-hero">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6">
        <Link to="/" className="flex items-center gap-2 font-display text-2xl">
          <span className="grid size-8 place-items-center text-foreground">
            <Flower2 className="size-8" />
          </span>
          BookEase
        </Link>
        <Link to="/" className="flex items-center gap-2 text-sm hover:underline">
          <ArrowLeft className="size-4" />
          Home
        </Link>
      </header>
      <main className="mx-auto max-w-5xl px-5 pt-8 pb-16 sm:pt-14">
        <div className="text-center">
          <h1 className="text-5xl font-normal tracking-tight sm:text-6xl">
            Studio plans &amp; pricing
          </h1>
          <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-muted-foreground">
            Demo pricing only. These sample rates and features won’t affect your account. No
            payments will be taken.
          </p>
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
            Get two months free with yearly billing
          </p>
        </div>
        <div className="mt-9 grid gap-4 md:grid-cols-3" aria-live="polite">
          {plans.map((plan) => (
            <article
              key={plan.name}
              className={`plan-entry rounded-2xl border p-6 shadow-soft lg:p-8 ${plan.name === "Solo" ? "bridal-plan border-primary bg-primary text-primary-foreground" : "bg-card text-card-foreground"}`}
            >
              <h2 className="text-3xl font-normal">{plan.name}</h2>
              <p className="mt-1 text-sm opacity-80">{plan.description}</p>
              <p className="my-7 flex flex-wrap items-baseline gap-2">
                <span className="text-4xl font-semibold tracking-tight">
                  ₹{(plan.monthly * (annual ? 10 : 1)).toLocaleString("en-IN")}
                </span>
                <span className="text-sm opacity-80">/ {annual ? "year" : "month"}</span>
              </p>
              <ul className="space-y-3 border-t border-current/20 pt-6 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {feature}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          {account?.user ? (
            <Button asChild>
              <Link to={account.profile?.onboarded ? "/dashboard" : "/onboarding"}>
                {account.profile?.onboarded ? "Open dashboard" : "Finish setup"}
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild size="lg">
                <Link to="/auth" search={{ mode: "signup" }}>
                  Start free
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/auth">Sign in</Link>
              </Button>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
