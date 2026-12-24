// Invoked by a trusted scheduler with the project's secret API key in `apikey`.
// Sends approved BookEase Meta WhatsApp templates for automated & manual events:
// - artist / new_booking       -> bookease_artist_new_booking_v1 (5 slots)
// - artist / reminder          -> bookease_artist_reminder_v1 (5 slots)
// - customer / confirmation    -> bookease_booking_confirmation_v1 (5 slots)
// - customer / reminder        -> bookease_appointment_reminder_v1 (5 slots)
// - customer / thank_you       -> bookease_appointment_thankyou_v1 (4 slots)
// - customer / payment_reminder -> bookease_payment_reminder_v1 (6 slots)
const PHONE_NUMBER_ID = "1413821271824487";
const GRAPH_VERSION = "v25.0";

type Claim = { job_id: string; token: string };
type Prepared = {
  job_id: string;
  phone: string;
  recipient_role: "customer" | "artist";
  event_type: "new_booking" | "confirmation" | "reminder" | "thank_you" | "payment_reminder";
  client_name: string;
  owner_name: string;
  business_name: string;
  service_name: string;
  appointment_at: string;
  amount: number | string;
  advance_paid: number | string;
  upi_id: string;
};

const reply = (status: number, data: Record<string, unknown>) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function equalSecret(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return difference === 0;
}

function serviceKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) return JSON.parse(keys).default ?? "";
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

async function rpc<T>(name: string, args: Record<string, unknown>, key: string): Promise<T> {
  const base = Deno.env.get("SUPABASE_URL");
  if (!base) throw new Error("missing_supabase_url");
  const response = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw new Error(`rpc_${name}_${response.status}`);
  const body = await response.text();
  return (body ? JSON.parse(body) : null) as T;
}

function appointmentParts(value: string): [string, string] {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("invalid_appointment_date");
  const options = { timeZone: "Asia/Kolkata" };
  return [
    new Intl.DateTimeFormat("en-IN", { ...options, day: "numeric", month: "long", year: "numeric" }).format(date),
    new Intl.DateTimeFormat("en-IN", { ...options, hour: "numeric", minute: "2-digit", hour12: true }).format(date),
  ];
}

function formatBalance(amount: number | string, advancePaid: number | string): string {
  const balance = Math.max(0, Number(amount ?? 0) - Number(advancePaid ?? 0));
  const rounded = Math.round(balance * 100) / 100;
  return `INR ${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2)}`;
}

function buildTemplate(job: Prepared): { name: string; values: string[] } {
  const [date, time] = appointmentParts(job.appointment_at);
  if (job.recipient_role === "artist" && job.event_type === "new_booking") {
    return {
      name: "bookease_artist_new_booking_v1",
      values: [job.owner_name, job.client_name, job.service_name, date, time],
    };
  }
  if (job.recipient_role === "artist" && job.event_type === "reminder") {
    return {
      name: "bookease_artist_reminder_v1",
      values: [job.owner_name, job.client_name, job.service_name, date, time],
    };
  }
  if (job.event_type === "confirmation") {
    return {
      name: "bookease_booking_confirmation_v1",
      values: [job.client_name, job.business_name, job.service_name, date, time],
    };
  }
  if (job.event_type === "thank_you") {
    return {
      name: "bookease_appointment_thankyou_v1",
      values: [job.client_name, job.business_name, job.service_name, date],
    };
  }
  if (job.event_type === "payment_reminder") {
    const upi = String(job.upi_id ?? "").trim();
    const paymentDetails = upi ? `UPI: ${upi}` : "Pay at the studio";
    return {
      name: "bookease_payment_reminder_v1",
      values: [
        job.client_name,
        job.business_name,
        job.service_name,
        date,
        formatBalance(job.amount, job.advance_paid),
        paymentDetails,
      ],
    };
  }
  return {
    name: "bookease_appointment_reminder_v1",
    values: [job.client_name, job.business_name, job.service_name, date, time],
  };
}

async function sendTemplateMessage(
  job: Prepared,
  token: string,
): Promise<{ outcome: string; messageId?: string; errorCode?: string }> {
  const { name, values } = buildTemplate(job);
  const parameters = values.map((value) => ({
    type: "text",
    text: String(value ?? "").trim().slice(0, 200) || "Appointment",
  }));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      signal: controller.signal,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: job.phone,
        type: "template",
        template: {
          name,
          language: { code: "en" },
          components: [{ type: "body", parameters }],
        },
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (response.ok && result.messages?.[0]?.id) {
      return { outcome: "accepted", messageId: result.messages[0].id };
    }
    const code = String(result.error?.code ?? response.status).slice(0, 80);
    return {
      outcome: response.status === 429 || response.status >= 500 ? "retry" : "failed",
      errorCode: `meta_${code}`,
    };
  } catch {
    // The request may have reached Meta. Retrying could send a duplicate.
    return { outcome: "unknown", errorCode: "meta_response_unknown" };
  } finally {
    clearTimeout(timeout);
  }
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return reply(405, { error: "method_not_allowed" });
  let key = "";
  try { key = serviceKey(); } catch { return reply(503, { error: "server_key_invalid" }); }
  if (!key) return reply(503, { error: "server_key_missing" });
  const supplied = request.headers.get("apikey") ?? "";
  if (!equalSecret(supplied, key)) return reply(401, { error: "unauthorized" });
  const input = await request.json().catch(() => ({}));
  if (input?.dry_run === true) {
    const base = Deno.env.get("SUPABASE_URL");
    if (!base) return reply(503, { error: "server_url_missing" });
    const now = encodeURIComponent(new Date().toISOString());
    const preview = await fetch(`${base}/rest/v1/whatsapp_reminder_jobs?select=id&status=eq.pending&due_at=lte.${now}&next_attempt_at=lte.${now}`, {
      method: "HEAD", headers: { apikey: key, prefer: "count=exact" },
    });
    if (!preview.ok) return reply(503, { error: "preview_unavailable" });
    const count = Number(preview.headers.get("content-range")?.split("/")[1] ?? 0);
    return reply(200, { dry_run: true, sending_enabled: Deno.env.get("WHATSAPP_REMINDERS_ENABLED") === "true", due_jobs: count });
  }
  if (Deno.env.get("WHATSAPP_REMINDERS_ENABLED") !== "true") return reply(200, { enabled: false, processed: 0 });
  const metaToken = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN");
  if (!metaToken) return reply(503, { error: "meta_token_missing" });

  try {
    const claims = await rpc<Claim[]>("claim_whatsapp_reminders", { p_limit: 25 }, key);
    const counts = { accepted: 0, failed: 0, retry: 0, unknown: 0, cancelled: 0 };
    for (const claim of claims) {
      const prepared = await rpc<Prepared[]>("prepare_whatsapp_reminder", { p_id: claim.job_id, p_token: claim.token }, key);
      if (!prepared.length) { counts.cancelled++; continue; }
      const result = await sendTemplateMessage(prepared[0], metaToken);
      await rpc("finish_whatsapp_reminder", {
        p_id: claim.job_id,
        p_token: claim.token,
        p_outcome: result.outcome,
        p_message_id: result.messageId ?? null,
        p_error_code: result.errorCode ?? null,
      }, key);
      counts[result.outcome as keyof typeof counts]++;
    }
    return reply(200, { enabled: true, processed: claims.length, ...counts });
  } catch (error) {
    console.error("whatsapp_reminders_worker_failed", error instanceof Error ? error.message : "unknown");
    return reply(500, { error: "worker_failed" });
  }
});
