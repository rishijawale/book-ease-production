import { InstallButton } from "@/components/install-app";
import { useState } from "react";
import { usePlanPrices } from "@/hooks/use-plan-prices";
import { canonical } from "@/lib/canonical";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { studio } from "@/lib/operations";
import {
  Flower2,
  CalendarDays,
  MessageCircle,
  Wallet,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import styles from "./-landing.module.css";
import { useProfile } from "@/hooks/use-profile";
import { LegalLinks } from "@/components/legal-links";
import { SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_PHONE_HREF } from "@/components/legal-page";

export const Route = createFileRoute("/")({
  // Keep the public entry page and its styles in the initial bundle.
  codeSplitGroupings: [],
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
    highlights: ["5 new bookings per month (IST)", "Appointment calendar", "Client directory"],
  },
  {
    name: "Solo Monthly",
    price: "solo_monthly",
    cadence: "every 30 days",
    featured: true,
    highlights: [
      "Unlimited bookings",
      "Public booking page",
      "Advance and balance tracking",
      "WhatsApp reminders and CSV export",
    ],
  },
  {
    name: "Solo Yearly",
    price: "solo_yearly",
    cadence: "per year",
    highlights: ["All Solo Monthly features", "One payment each year", "Annual auto-renewal"],
  },
];

const diary = [
  {
    date: "Friday, 13 February",
    bookings: [
      ["9:00 am", "Mira Shah", "Engagement makeup", "₹2,000"],
      ["3:30 pm", "Diya Roy", "Party makeup", "₹1,000"],
    ],
  },
  {
    date: "Saturday, 14 February",
    bookings: [
      ["6:30 am", "Ananya Rao", "Bridal makeup", "₹5,000"],
      ["2:00 pm", "Isha Patel", "Bridal mehendi", "₹2,500"],
    ],
  },
  {
    date: "Sunday, 15 February",
    bookings: [
      ["8:00 am", "Aditi Jain", "Saree draping", "₹500"],
      ["4:00 pm", "Zoya Khan", "Reception makeup", "₹3,000"],
    ],
  },
];

function DiaryPreview() {
  const [day, setDay] = useState(1);
  const sample = diary[day];
  return (
    <figure className={styles.arch} aria-label="Interactive sample booking calendar">
      <figcaption>Sample studio diary</figcaption>
      <div className={styles.diary}>
        <div className={styles.date}>
          <button
            type="button"
            aria-label="Previous sample day"
            onClick={() => setDay((day + diary.length - 1) % diary.length)}
          >
            <ChevronLeft size={18} />
          </button>
          <strong aria-live="polite">{sample.date}</strong>
          <button
            type="button"
            aria-label="Next sample day"
            onClick={() => setDay((day + 1) % diary.length)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        {sample.bookings.map(([time, name, service, amount]) => (
          <div className={styles.appointment} key={name}>
            <span>{time}</span>
            <div>
              <strong>{name}</strong>
              {service}
              <small>
                <Check size={14} aria-hidden />
                {amount} advance recorded
              </small>
            </div>
          </div>
        ))}
      </div>
    </figure>
  );
}

function Landing() {
  const prices = usePlanPrices();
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
            <h1>One diary for every booking.</h1>
            <p>
              BookEase helps makeup and mehendi artists in India organise appointments, track
              advances and send WhatsApp reminders.
            </p>
            <div className={styles.actions}>
              {studioLink ?? (
                <Link className={styles.cta} to="/auth" search={{ mode: "signup" }}>
                  Try free for 2 days <ArrowUpRight size={17} aria-hidden />
                </Link>
              )}
              <Link to="/pricing">View plans</Link>
            </div>
            <InstallButton />
          </div>
          <DiaryPreview />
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
        <section id="pricing" className={styles.pricing} aria-label="Subscription pricing">
          <div className={styles.pricingHeader}>
            <div>
              <h2>Choose your plan</h2>
              <p>
                Try Solo free for 2 days. No card or payment mandate required. Keep the Free plan if
                you don’t subscribe.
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
                  {plan.price === "₹0" || prices.data?.[plan.price] ? (
                    <>
                      <strong>{prices.data?.[plan.price] ?? plan.price}</strong>{" "}
                      <span>{plan.cadence}</span>
                    </>
                  ) : prices.isError ? (
                    <Link to="/pricing">Check current pricing</Link>
                  ) : (
                    <span role="status">Loading price…</span>
                  )}
                </p>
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
            checkout. Paid plans renew automatically through Cashfree. Read our{" "}
            <Link to="/terms">Terms</Link>, <Link to="/refunds">Refunds &amp; Cancellations</Link>,
            and <Link to="/privacy">Privacy Policy</Link>.
          </p>
        </section>
        <section className={styles.aboutStrip} aria-label="Business information">
          <h2>About BookEase</h2>
          <p>
            BookEase is subscription software for independent makeup artists, bridal stylists and
            mehendi artists, owned and operated by Chirag Sanjay Gadiya (CreatesCreative). Access is
            digital and starts immediately. BookEase charges only for software subscriptions.
            Artists provide their own services and collect payments directly from clients.
          </p>
        </section>
      </main>
      <footer>
        <div>
          <b>BookEase</b>
          <span>© {new Date().getFullYear()} Chirag Sanjay Gadiya</span>
        </div>
        <div>
          <a href={SUPPORT_PHONE_HREF}>{SUPPORT_PHONE}</a>
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </div>
        <LegalLinks />
      </footer>
    </div>
  );
}
