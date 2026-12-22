const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Privacy Policy | BookEase</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; color: #30202b; background: #fffaf7; }
    body { max-width: 760px; margin: 0 auto; padding: 48px 24px; line-height: 1.65; }
    h1, h2 { line-height: 1.2; color: #4d1434; }
    h1 { font-size: 2.4rem; } h2 { margin-top: 2rem; font-size: 1.25rem; }
    a { color: #7b2b58; }
  </style>
</head>
<body>
  <main>
    <h1>BookEase Privacy Policy</h1>
    <p>Last updated: 21 December 2026</p>
    <p>BookEase helps beauty professionals manage appointments and communicate with customers. This policy explains how information is used when you use BookEase or book through a BookEase page.</p>

    <h2>Information we collect</h2>
    <p>For professionals, we process account details, business profile details, services, availability, bookings, client records, and payment records entered into the app. For customers, we process the contact and appointment details supplied in a booking, such as name, phone number, email if provided, selected services, date, time, and notes. We also process technical information needed to operate and secure the service.</p>

    <h2>How we use information</h2>
    <p>We use this information to provide booking and account features, show appointments to the relevant professional, maintain booking records, support users, prevent abuse, and send service communications. WhatsApp appointment reminders are sent only where the customer has opted in and the professional has enabled them. Customers can reply STOP to opt out of further WhatsApp reminders.</p>

    <h2>Services that process information</h2>
    <p>BookEase uses Supabase for account and application infrastructure, Google for Google sign-in when chosen, and Meta's WhatsApp Business Platform for WhatsApp messages when enabled. Information needed for these functions is shared with the relevant provider. A professional can view the booking details supplied by their customers.</p>

    <h2>Storage and security</h2>
    <p>We keep information for as long as needed to provide the service, meet applicable obligations, and resolve disputes. We use access controls and other reasonable security measures, but no online service can guarantee absolute security.</p>

    <h2>Your choices and requests</h2>
    <p>You may update your professional profile in BookEase. To request access to, correction of, or deletion of personal information, email <a href="mailto:createscreative.in@gmail.com">createscreative.in@gmail.com</a>. Customers can also contact the professional with whom they booked. We may need to keep some records where required by law or for legitimate recordkeeping.</p>

    <h2>Changes</h2>
    <p>We may update this policy as the service changes. The date above shows when it was last revised.</p>

    <h2>Contact</h2>
    <p>BookEase: <a href="mailto:createscreative.in@gmail.com">createscreative.in@gmail.com</a></p>
  </main>
</body>
</html>`;

// Supabase serves Edge Function HTML as text in some clients. Present the
// policy as readable plain text at this public URL.
const policy = html
  .replace(/<head>[\s\S]*?<\/head>/i, "")
  .replace(/<[^>]+>/g, "")
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean)
  .join("\n\n");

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
