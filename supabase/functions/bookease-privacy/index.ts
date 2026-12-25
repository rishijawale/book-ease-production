// This plain-text URL remains registered with Meta. Keep its policy content in
// sync with the public /privacy route when the policy changes.
const policy = `BookEase Privacy Policy

Last updated: 25 December 2026

How BookEase handles information from professionals and customers who book through their pages.

Information we process

For professionals, we process account and business profile details, services, availability, bookings, client records, and payment or subscription records. For customers, we process details supplied in a booking, including name, phone number, email if provided, selected services, appointment time, and notes. We also process technical information needed to operate and secure the service.

How we use information

We use this information to provide accounts and booking features, show appointments to the relevant professional, keep records, handle billing and support requests, prevent abuse, and send service communications. WhatsApp appointment reminders are sent only when the customer has opted in and the professional has enabled them. Customers can reply STOP to opt out of further WhatsApp reminders.

Service providers and sharing

BookEase uses Supabase for account and application infrastructure, Google for sign-in when selected, Meta's WhatsApp Business Platform for enabled WhatsApp messages, Cashfree for subscription payments, and Cloudflare to host the web application. We share information needed for these functions with the relevant provider. A professional can view booking details supplied by their customers.

Storage and security

We retain information as needed to provide the service, meet applicable obligations, and resolve disputes. We use access controls and other reasonable security measures, though no online service can guarantee absolute security.

Your choices and requests

Professionals may update their profile in BookEase. To request access to, correction of, or deletion of personal information, email createscreative.in@gmail.com. Customers may also contact the professional with whom they booked. Some records may need to be retained where required by law or for legitimate recordkeeping.

Changes and contact

We may update this policy as the service changes. The date above shows its last revision. Contact Chirag Sanjay Gadiya (CreatesCreative) about privacy at createscreative.in@gmail.com.
`;

Deno.serve((request: Request) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  return new Response(request.method === "HEAD" ? null : policy, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
