import { canonical } from "@/lib/canonical";
import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection, PlanPriceTable, SUPPORT_EMAIL } from "@/components/legal-page";

export const Route = createFileRoute("/refunds")({
  head: () => ({
    links: canonical("/refunds"),
    meta: [{ title: "Refunds & Cancellations — BookEase" }],
  }),
  component: Refunds,
});

function Refunds() {
  return (
    <LegalPage
      title="Refunds & Cancellations"
      description="How BookEase Solo subscription charges, cancellations, and refund requests work."
    >
      <LegalSection title="Products and prices">
        <PlanPriceTable />
      </LegalSection>
      <LegalSection title="Cancel a subscription">
        <p>
          Solo Monthly and Solo Yearly renew automatically. To stop future renewals, email{" "}
          <a
            className="text-primary underline"
            href={`mailto:${SUPPORT_EMAIL}?subject=Cancel%20BookEase%20Solo`}
          >
            {SUPPORT_EMAIL}
          </a>{" "}
          from your BookEase account email and include your account name and plan. Please contact us
          before the next scheduled debit shown in Settings → Billing. We will confirm once
          cancellation is processed.
        </p>
        <p>
          Cancellation stops future subscription charges. Solo access continues through the paid
          period already in effect, then the account moves to the Free plan. You can also manage a
          payment mandate through your payment provider, but please tell us so we can check your
          BookEase subscription status.
        </p>
      </LegalSection>
      <LegalSection title="Refunds">
        <p>
          We do not offer voluntary refunds for a paid Solo period, including unused time after
          cancellation. This does not limit any refund or other remedy required by applicable law.
          If a charge was duplicated, unauthorised, or made after a confirmed cancellation, contact
          us and we will investigate.
        </p>
        <p>
          Send refund requests to{" "}
          <a
            className="text-primary underline"
            href={`mailto:${SUPPORT_EMAIL}?subject=BookEase%20refund%20request`}
          >
            {SUPPORT_EMAIL}
          </a>{" "}
          with your account email, payment date, amount, and transaction reference. Do not email
          card numbers, UPI PINs, or passwords. Approved refunds are initiated within{" "}
          <strong>5–7 business days</strong> to the original payment method where supported; final
          credit timing depends on your bank or UPI provider.
        </p>
      </LegalSection>
      <LegalSection title="Free plan and trial">
        <p>
          The Free plan and two-day trial cost ₹0, so there is no subscription payment to refund for
          either. The trial does not create a payment mandate.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
