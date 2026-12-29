import { canonical } from "@/lib/canonical";
import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection, OWNER_NAME, SUPPORT_EMAIL } from "@/components/legal-page";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    links: canonical("/privacy"),
    meta: [{ title: "Privacy Policy — BookEase" }],
  }),
  component: Privacy,
});

function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      description="How BookEase handles information from professionals and customers who book through their pages."
    >
      <LegalSection title="Information we process">
        <p>
          For professionals, we process account and business profile details, services,
          availability, bookings, client records, and payment or subscription records. For
          customers, we process details supplied in a booking, including name, phone number, email
          if provided, selected services, appointment time, and notes. We also process technical
          information needed to operate and secure the service.
        </p>
      </LegalSection>
      <LegalSection title="How we use information">
        <p>
          We use this information to provide accounts and booking features, show appointments to the
          relevant professional, keep records, handle billing and support requests, prevent abuse,
          and send service communications. WhatsApp appointment reminders are sent only when the
          customer has opted in and the professional has enabled them. Customers can reply STOP to
          opt out of further WhatsApp reminders.
        </p>
      </LegalSection>
      <LegalSection title="Service providers and sharing">
        <p>
          BookEase uses Supabase for account and application infrastructure, Google for sign-in when
          selected, Meta's WhatsApp Business Platform for enabled WhatsApp messages, Cashfree for
          subscription payments, and Cloudflare to host the web application. We share information
          needed for these functions with the relevant provider. A professional can view booking
          details supplied by their customers.
        </p>
      </LegalSection>
      <LegalSection title="Storage and security">
        <p>
          We retain information as needed to provide the service, meet applicable obligations, and
          resolve disputes. We use access controls and other reasonable security measures, though no
          online service can guarantee absolute security.
        </p>
      </LegalSection>
      <LegalSection title="Your choices and requests">
        <p>
          Professionals may update their profile in BookEase. To request access to, correction of,
          or deletion of personal information, email{" "}
          <a className="text-primary underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
          . Customers may also contact the professional with whom they booked. Some records may need
          to be retained where required by law or for legitimate recordkeeping.
        </p>
      </LegalSection>
      <LegalSection title="Changes and contact">
        <p>
          We may update this policy as the service changes. The date above shows its last revision.
          Contact {OWNER_NAME} (CreatesCreative) about privacy at{" "}
          <a className="text-primary underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
