import { Link } from "@tanstack/react-router";
import { Flower2 } from "lucide-react";
import type { ReactNode } from "react";
import { LegalLinks } from "@/components/legal-links";

export const SUPPORT_EMAIL = "createscreative.in@gmail.com";
export const SUPPORT_PHONE = "+91 70280 70204";
export const SUPPORT_PHONE_HREF = "tel:+917028070204";
export const OWNER_NAME = "Chirag Sanjay Gadiya";
export const BUSINESS_NAME = "BookEase";
export const BUSINESS_CATEGORY =
  "SaaS — Appointment Scheduling & Studio Management Software";
export const POLICY_UPDATED = "27 December 2026";

export function LegalPage({
  title,
  description,
  eyebrow,
  children,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <div className="studio-public min-h-screen bg-gradient-hero">
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-6">
        <Link to="/" className="flex items-center gap-2 font-display text-2xl">
          <Flower2 className="size-7" aria-hidden="true" />
          BookEase
        </Link>
        <nav aria-label="Main" className="flex items-center gap-4 text-sm">
          <Link to="/pricing" className="hover:underline">
            Pricing
          </Link>
          <Link to="/" className="hover:underline">
            Home
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-4xl px-5 pb-16 pt-2 sm:pt-6">
        <article className="rounded-3xl border border-border bg-card p-6 text-card-foreground shadow-soft sm:p-10">
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
            {eyebrow ?? "BookEase Policies"}
          </p>
          <h1 className="mt-3 font-display text-4xl tracking-tight sm:text-5xl">{title}</h1>
          <p className="mt-3 text-xs text-muted-foreground">Last updated: {POLICY_UPDATED}</p>
          {description && (
            <p className="mt-5 text-sm leading-relaxed text-muted-foreground">{description}</p>
          )}
          <div className="mt-8 space-y-8 text-sm leading-relaxed text-muted-foreground">
            {children}
          </div>
        </article>
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground">
          <span>
            © {new Date().getFullYear()} BookEase · Owned &amp; operated by {OWNER_NAME}
          </span>
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-2xl text-foreground">{title}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </section>
  );
}

export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

import { usePlanPrices } from "@/hooks/use-plan-prices";
export function PlanPriceTable() {
  const { data } = usePlanPrices();
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-muted/60 text-foreground">
          <tr>
            <th className="px-4 py-3 font-semibold">Product / Service</th>
            <th className="px-4 py-3 font-semibold">Price (INR)</th>
            <th className="px-4 py-3 font-semibold">Details</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-border">
            <td className="px-4 py-3 font-medium text-foreground">BookEase Free</td>
            <td className="px-4 py-3">₹0</td>
            <td className="px-4 py-3">
              5 new bookings per calendar month (IST), appointment calendar and client directory.
            </td>
          </tr>
          <tr className="border-t border-border">
            <td className="px-4 py-3 font-medium text-foreground">2-Day Free Trial</td>
            <td className="px-4 py-3">₹0</td>
            <td className="px-4 py-3">
              Full Solo access for 2 days. Available once per account. No mandate required.
            </td>
          </tr>
          <tr className="border-t border-border">
            <td className="px-4 py-3 font-medium text-foreground">BookEase Solo Monthly</td>
            <td className="px-4 py-3">{data?.solo_monthly ?? "See pricing"} / 30 days</td>
            <td className="px-4 py-3">
              Unlimited bookings, public booking page, advance and balance tracking, WhatsApp
              reminders and messages, and CSV export. Auto-renews every 30 days.
            </td>
          </tr>
          <tr className="border-t border-border">
            <td className="px-4 py-3 font-medium text-foreground">BookEase Solo Yearly</td>
            <td className="px-4 py-3">{data?.solo_yearly ?? "See pricing"} / year</td>
            <td className="px-4 py-3">
              The same Solo features, billed yearly. Auto-renews every year.
            </td>
          </tr>
        </tbody>
      </table>
      <p className="border-t border-border px-4 py-3 text-xs">
        All prices are listed in Indian Rupees (INR). Applicable taxes, if any, are shown before
        checkout. No physical shipping — access is delivered digitally and instantly upon account
        activation. Payments are processed securely by Cashfree.
      </p>
    </div>
  );
}
