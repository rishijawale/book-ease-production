import { createFileRoute, Link } from "@tanstack/react-router";
import {
  LegalPage,
  LegalSection,
  OWNER_NAME,
  PlanPriceTable,
  SUPPORT_EMAIL,
} from "@/components/legal-page";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: "Terms & Conditions — BookEase" }] }),
  component: Terms,
});

function Terms() {
  return (
    <LegalPage
      title="Terms & Conditions"
      description="These terms apply to professionals who use BookEase and customers who book through a BookEase page."
    >
      <LegalSection title="The service">
        <p>
          BookEase is owned and operated by <strong>{OWNER_NAME}</strong> (CreatesCreative). It
          helps beauty professionals manage services,
          appointments, clients, and related communications. A booking made through a professional's
          page is between that professional and the customer; BookEase provides the booking
          software.
        </p>
        <p>
          You must provide accurate information, keep your account secure, and use the service
          lawfully. Professionals are responsible for their services, availability, prices charged
          to customers, and handling customer requests.
        </p>
      </LegalSection>
      <LegalSection title="Plans and payments">
        <PlanPriceTable />
        <p>
          The two-day trial starts when a professional account is created. It does not require
          payment details or a mandate. After the trial, the account uses the Free plan unless a
          paid Solo subscription is active.
        </p>
        <p>
          Solo subscriptions renew automatically at the selected interval after a payment mandate is
          authorised. Cashfree processes payments. The amount and next charge details are shown
          during checkout and in the Billing section of Settings. Any applicable taxes or payment
          charges will be shown before payment.
        </p>
        <p>
          For cancellation and refund requests, read our{" "}
          <Link to="/refunds" className="text-primary underline">
            Refunds &amp; Cancellations policy
          </Link>
          .
        </p>
      </LegalSection>
      <LegalSection title="Communications and data">
        <p>
          BookEase may send account and booking communications needed to run the service. WhatsApp
          reminders require the customer's opt-in and the professional's enabled settings. See our{" "}
          <Link to="/privacy" className="text-primary underline">
            Privacy Policy
          </Link>{" "}
          for how information is handled.
        </p>
      </LegalSection>
      <LegalSection title="Availability and changes">
        <p>
          We may maintain, improve, or change features and plans. We will show material price or
          plan changes before they apply to a renewal. Service availability can be affected by
          maintenance or third-party providers.
        </p>
      </LegalSection>
      <LegalSection title="Contact">
        <p>
          For account, billing, or service questions, email{" "}
          <a className="text-primary underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
