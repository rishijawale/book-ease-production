import { canonical } from "@/lib/canonical";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BUSINESS_CATEGORY,
  BUSINESS_NAME,
  LegalPage,
  LegalSection,
  OWNER_NAME,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
  SUPPORT_PHONE_HREF,
} from "@/components/legal-page";

export const Route = createFileRoute("/contact")({
  head: () => ({
    links: canonical("/contact"),
    meta: [{ title: "Contact Us — BookEase" }],
  }),
  component: Contact,
});

function Contact() {
  return (
    <LegalPage
      title="Contact Us"
      description="Support for BookEase accounts, bookings, subscriptions, and privacy requests."
    >
      <LegalSection title="Business details">
        <p>
          <strong>Brand / Product:</strong> {BUSINESS_NAME}
          <br />
          <strong>Owned &amp; Operated By:</strong> {OWNER_NAME} (CreatesCreative)
          <br />
          <strong>Business Category:</strong> {BUSINESS_CATEGORY}
          <br />
          <strong>Customers Served:</strong> Independent makeup artists, bridal stylists, and
          mehendi artists in India
          <br />
          <strong>Phone:</strong>{" "}
          <a className="text-primary underline" href={SUPPORT_PHONE_HREF}>
            {SUPPORT_PHONE}
          </a>
          <br />
          <strong>Email:</strong>{" "}
          <a className="text-primary underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
          <br />
          <strong>Support Hours:</strong> Monday – Saturday, 10:00 AM – 6:00 PM IST (typical
          response within 1–2 business days)
        </p>
      </LegalSection>
      <LegalSection title="Phone &amp; email support">
        <p>
          BookEase is owned and operated by <strong>{OWNER_NAME}</strong> (CreatesCreative). Call us
          at{" "}
          <a className="text-primary underline" href={SUPPORT_PHONE_HREF}>
            {SUPPORT_PHONE}
          </a>{" "}
          during support hours or email{" "}
          <a className="text-primary underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>{" "}
          with your BookEase account email and a short description of the issue.
        </p>
        <p>
          For billing questions, include the plan, charge date, and transaction reference if
          available. Do not send passwords, one-time codes, card numbers, or UPI PINs.
        </p>
      </LegalSection>
      <LegalSection title="Booking questions">
        <p>
          If you booked an appointment with a professional through BookEase, contact that
          professional directly about the service, appointment changes, or a payment made to them.
          For a technical issue with the booking page, email us.
        </p>
      </LegalSection>
      <LegalSection title="Grievance redressal">
        <p>
          For unresolved billing, refund, or privacy concerns, email{" "}
          <a className="text-primary underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>{" "}
          with the subject line <strong>Grievance — BookEase</strong>. Complaints are acknowledged
          within 2 business days and addressed in accordance with applicable Indian law.
        </p>
      </LegalSection>
      <LegalSection title="Policies">
        <p>
          Read the{" "}
          <Link className="text-primary underline" to="/terms">
            Terms &amp; Conditions
          </Link>
          ,{" "}
          <Link className="text-primary underline" to="/refunds">
            Refunds &amp; Cancellations
          </Link>
          , and{" "}
          <Link className="text-primary underline" to="/privacy">
            Privacy Policy
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
