import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Flower2,
  CalendarDays,
  MessageCircle,
  Wallet,
  ArrowUpRight,
  Check,
} from "lucide-react";
import styles from "./-landing.module.css";
import { useProfile } from "@/hooks/use-profile";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BookEase — Booking studio for Makeup & Mehendi artists" },
      {
        name: "description",
        content:
          "Manage bookings, clients, payments and WhatsApp messages in one place. Built for freelance makeup and mehendi artists in India.",
      },
      { property: "og:title", content: "BookEase — Booking studio for Makeup & Mehendi artists" },
      {
        property: "og:description",
        content: "The elegant way to run your bridal & beauty business.",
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

function Landing() {
  const { data: account } = useProfile();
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
            <h1>A little more time for your brides.</h1>
            <p>
              Keep every makeup trial, mehendi booking and advance payment in one place, from the
              first enquiry to the wedding day.
            </p>
            <div className={styles.actions}>
              {studioLink ?? (
                <Link className={styles.cta} to="/auth" search={{ mode: "signup" }}>
                  Start free <ArrowUpRight size={17} aria-hidden />
                </Link>
              )}
              <Link to="/pricing">See pricing</Link>
            </div>
          </div>
          <figure className={styles.arch} aria-label="Example bridal booking">
            <div className={styles.invite}>
              ✦ &nbsp; Saturday, 14 February &nbsp; ✦<div className={styles.name}>Ananya Rao</div>
              Bridal makeup
              <div className={styles.details}>
                <b>6:30 am</b> Udaipur
              </div>
            </div>
            <div className={styles.stamp}>
              <Check size={15} aria-hidden />
              ₹5,000 advance paid
            </div>
          </figure>
        </section>
        <section className={styles.features} aria-label="Studio features">
          {features.map(({ icon: Icon, title, body }) => (
            <div key={title}>
              <Icon size={27} strokeWidth={1.6} aria-hidden />
              <h2>{title}</h2>
              <p>{body}</p>
            </div>
          ))}
        </section>
      </main>
      <footer>
        <b>BookEase</b>
        <span>For makeup &amp; mehendi artists in India</span>
        <a href="https://hmodfneztkgodqqkrkdh.supabase.co/functions/v1/bookease-privacy">
          Privacy Policy
        </a>
      </footer>
    </div>
  );
}
