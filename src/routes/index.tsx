import { canonical } from "@/lib/canonical";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { studio } from "@/lib/operations";
import { Flower2, CalendarDays, MessageCircle, Wallet, ArrowUpRight, Check } from "lucide-react";
import styles from "./-landing.module.css";
import { useProfile } from "@/hooks/use-profile";
import { LegalLinks } from "@/components/legal-links";
import { SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_PHONE_HREF } from "@/components/legal-page";

export const Route = createFileRoute("/")({
  head: () => ({
    links: canonical("/"),
    meta: [
      { title: "BookEase — Booking Management Software (SaaS) for Artists" },
      {
        name: "description",
        content:
          "BookEase is booking and client management software for freelance makeup and mehendi artists in India. Free plan ₹0, 2-day trial, monthly and annual Solo subscriptions.",
      },
      {
        property: "og:title",
        content: "BookEase — Booking Management Software (SaaS) for Artists",
      },
      {
        property: "og:description",
        content:
          "Cloud-based scheduling, client directory, advance tracking and WhatsApp reminders for independent makeup & mehendi artists. Plans from ₹0.",
      },
    ],
  }),
  component: Landing,
});

const features = [
  {
    icon: CalendarDays,
    title: "See your schedule",
    body: "Check event times and availability before confirming a date.",
  },
  {
    icon: Wallet,
    title: "Track every advance",
    body: "See what each client has paid and how much is still due.",
  },
  {
    icon: MessageCircle,
    title: "Stay in touch",
    body: "Send confirmations and reminders through WhatsApp.",
  },
];

const pricingPlans = [
  {
    name: "Free",
    price: "₹0",
    cadence: "forever",
    summary: "Keep your calendar and client list after your trial or subscription ends.",
    highlights: ["5 new bookings per month (IST)", "Appointment calendar", "Client directory"],
  },
  {
    name: "2-Day Free Trial",
    price: "₹0",
    cadence: "2 days",
    summary: "Included once with every new account. No card or mandate required.",
    highlights: [
      "Full Solo software access",
      "Public booking page preview",
      "Zero upfront commitment",
    ],
  },
  {
    name: "Solo Monthly",
    price: "solo_monthly",
    cadence: "per 30 days",
    summary: "Full SaaS booking suite for independent makeup & mehendi artists.",
    highlights: [
      "Unlimited bookings",
      "Public booking page",
      "Advance & balance ledger + WhatsApp reminders",
      "CSV export · auto-renews every 30 days",
    ],
    featured: true,
  },
  {
    name: "Solo Yearly",
    price: "solo_yearly",
    cadence: "per year",
    summary: "Everything in Solo Monthly with annual billing.",
    highlights: [
      "Unlimited bookings & public page",
      "Advance ledger & WhatsApp reminders",
      "CSV export · auto-renews yearly",
    ],
  },
];

import {usePlanPrices} from "@/hooks/use-plan-prices"
function Landing() {
  const prices=usePlanPrices()
  const { data: account } = useProfile();
  const access = useQuery({
    queryKey: ["studio-tools", account?.user.id],
    enabled: !!account?.user,
    queryFn: () => studio(),
  });
  if (account && access.data?.admin) return <Navigate to="/admin" replace />;
  const ready = account?.profile?.onboarded;
  const studioLink = account?.user ? (
    <Link className={styles.cta} to={ready ? "/dashboard" : "/onboarding"}>
      {ready ? "Open dashboard" : "Finish setup"}
    </Link>
  ) : null;
  return (
    <div className={styles.page}>
      <header>
        <Link className={styles.brand} to="/">
          <Flower2 size={31} aria-hidden /> BookEase
        </Link>
        <nav aria-label="Main">
          <Link to="/pricing">Pricing</Link>
          {studioLink ?? (
            <>
              <Link to="/auth">Sign in</Link>
              <Link className={styles.cta} to="/auth" search={{ mode: "signup" }}>
                Get started
              </Link>
            </>
          )}
        </nav>
      </header>
      <main>
        <section className={styles.hero}>
          <div>
            <p className={styles.eyebrow}>SaaS · Booking Management Software</p>
            <h1>Booking software built for makeup &amp; mehendi artists.</h1>
            <p>
              BookEase is a cloud-based subscription software for independent makeup artists, bridal
              stylists, and mehendi artists in India to manage appointments, clients, advance
              records, and WhatsApp reminders.
            </p>
            <div className={styles.actions}>
              {studioLink ?? (
                <Link className={styles.cta} to="/auth" search={{ mode: "signup" }}>
                  Start 2-day free trial <ArrowUpRight size={17} aria-hidden />
                </Link>
              )}
              <Link to="/pricing">View plans from ₹0</Link>
            </div>
          </div>
          <figure className={styles.arch} aria-label="Sample software booking preview">
            <div className={styles.invite}>
              ✦ &nbsp; Saturday, 14 February &nbsp; ✦<div className={styles.name}>Ananya Rao</div>
              Bridal makeup
              <div className={styles.details}>
                <b>6:30 am</b> Udaipur
              </div>
            </div>
            <div className={styles.stamp}>
              <Check size={15} aria-hidden />
              ₹5,000 advance recorded
            </div>
            <figcaption className={styles.previewCaption}>
              Sample booking
            </figcaption>
          </figure>
        </section>
        <section className={styles.features} aria-label="Software features">
          {features.map(({ icon: Icon, title, body }) => (
            <div key={title}>
              <Icon size={27} strokeWidth={1.6} aria-hidden />
              <h2>{title}</h2>
              <p>{body}</p>
            </div>
          ))}
        </section>
        <section className={styles.aboutStrip} aria-label="About the software and customers">
          <div>
            <p className={styles.sectionEyebrow}>Single Line of Business</p>
            <h2>What BookEase sells &amp; who it is for</h2>
            <p>
              BookEase is a <strong>B2B SaaS subscription software</strong> owned and operated by{" "}
              <strong>Chirag Sanjay Gadiya</strong> (CreatesCreative). Our customers are independent
              makeup artists, bridal stylists, and mehendi artists in India who subscribe to manage
              their studio calendar and client records.
            </p>
          </div>
          <div className={styles.scopeNote}>
            <strong>Software only:</strong> BookEase does <em>not</em> sell makeup, mehendi, or
            bridal services directly, and does <em>not</em> process end-customer booking payments on
            behalf of artists. Payments on this website are exclusively for BookEase software
            subscriptions.
          </div>
        </section>
        <section id="pricing" className={styles.pricing} aria-label="Subscription pricing">
          <div className={styles.pricingHeader}>
            <div>
              <p className={styles.sectionEyebrow}>Transparent Pricing (INR)</p>
              <h2>Subscription plans</h2>
              <p>
                Every new account starts with a 2-day free trial (₹0, no mandate required). Instant
                digital access — no physical shipping.
              </p>
            </div>
            <Link className={styles.pricingLink} to="/pricing">
              Compare &amp; subscribe <ArrowUpRight size={16} aria-hidden />
            </Link>
          </div>
          <div className={styles.planGrid}>
            {pricingPlans.map((plan) => (
              <article
                key={plan.name}
                className={`${styles.planCard} ${plan.featured ? styles.planCardFeatured : ""}`}
              >
                <h3>{plan.name}</h3>
                <p className={styles.planPrice}>
                  <strong>{plan.price.startsWith("solo_") ? prices.data?.[plan.price] ?? "See pricing" : plan.price}</strong> <span>{plan.cadence}</span>
                </p>
                <p className={styles.planSummary}>{plan.summary}</p>
                <ul>
                  {plan.highlights.map((item) => (
                    <li key={item}>
                      <Check size={14} aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <p className={styles.pricingFootnote}>
            All prices are listed in Indian Rupees (INR). Applicable taxes, if any, are shown before
            checkout. Recurring subscription payments are processed securely by Cashfree. Read our{" "}
            <Link to="/terms">Terms</Link>, <Link to="/refunds">Refunds &amp; Cancellations</Link>,
            and <Link to="/privacy">Privacy Policy</Link>.
          </p>
        </section>
      </main>
      <footer>
        <b>BookEase</b>
        <span>
          © {new Date().getFullYear()} BookEase · Owned &amp; operated by Chirag Sanjay Gadiya ·{" "}
          <a href={SUPPORT_PHONE_HREF}>{SUPPORT_PHONE}</a> ·{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </span>
        <LegalLinks />
      </footer>
    </div>
  );
}
