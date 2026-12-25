import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { useProfile } from "@/hooks/use-profile";
import { getAdminOverview } from "@/lib/admin";

export const Route = createFileRoute("/_authenticated/admin")({ component: AdminPage });

const date = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
    : "—";
const money = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function AdminPage() {
  const { data: account } = useProfile();
  const overview = useQuery({
    queryKey: ["admin-overview", account?.user?.id],
    queryFn: getAdminOverview,
    enabled: !!account?.user?.id,
    retry: false,
  });
  if (overview.isError)
    return (
      <main className="min-h-screen bg-background px-5 py-12 text-foreground">
        <div className="mx-auto max-w-4xl">
          <h1 className="text-2xl font-semibold">Admin panel unavailable</h1>
          <p className="mt-2 text-muted-foreground">
            This page is limited to BookEase operators. If you should have access, check that the
            admin database migration and Edge Function are deployed.
          </p>
          <Link className="mt-5 inline-block text-primary underline" to="/dashboard">
            Return to studio
          </Link>
        </div>
      </main>
    );
  if (!overview.data)
    return (
      <main className="min-h-screen bg-background px-5 py-12 text-foreground">
        Loading admin overview…
      </main>
    );
  const data = overview.data;
  const artistName = (id: string) =>
    data.artists.find((artist) => artist.id === id)?.business_name ?? id.slice(0, 8);
  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link to="/dashboard" className="text-sm text-primary underline">
              ← Studio dashboard
            </Link>
            <div className="mt-3 flex items-center gap-2">
              <ShieldCheck className="size-6 text-primary" />
              <h1 className="text-3xl font-semibold">BookEase admin</h1>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Read-only operations overview · refreshed {date(data.generated_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => overview.refetch()}
            className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm hover:bg-muted"
          >
            <RefreshCw className="size-4" />
            Refresh
          </button>
        </header>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Artists", data.artists.length],
            ["Recent bookings", data.bookings.length],
            ["Recent WhatsApp jobs", data.messages.length],
            ["Recent billing orders", data.orders.length],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border bg-card p-5">
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="mt-2 text-3xl font-semibold">{value}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Lists show the latest 50 records; artists and plans show up to 100. These are not all-time
          totals.
        </p>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Artists and plans</h2>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="p-3">Artist</th>
                  <th className="p-3">Booking page</th>
                  <th className="p-3">Billing status</th>
                  <th className="p-3">Plan</th>
                </tr>
              </thead>
              <tbody>
                {data.artists.map((artist) => {
                  const plan = data.subscriptions.find((row) => row.user_id === artist.id);
                  return (
                    <tr key={artist.id} className="border-t">
                      <td className="p-3">
                        <span className="font-medium">
                          {artist.business_name ?? "Unnamed studio"}
                        </span>
                        <span className="block text-muted-foreground">
                          {artist.owner_name ?? "—"}
                        </span>
                      </td>
                      <td className="p-3">{artist.slug ? `/a/${artist.slug}` : "—"}</td>
                      <td className="p-3">{plan?.status ?? "No record"}</td>
                      <td className="p-3">{artist.effective_plan ?? "Unknown"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">WhatsApp delivery</h2>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="p-3">Updated</th>
                  <th className="p-3">Artist</th>
                  <th className="p-3">Message</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Error</th>
                </tr>
              </thead>
              <tbody>
                {data.messages.map((message) => (
                  <tr key={message.id} className="border-t">
                    <td className="p-3">{date(message.updated_at)}</td>
                    <td className="p-3">{artistName(message.user_id)}</td>
                    <td className="p-3">
                      {message.recipient_role} · {message.event_type}
                    </td>
                    <td className="p-3">{message.status}</td>
                    <td className="p-3">{message.error_code ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.messages.length && (
            <p className="text-sm text-muted-foreground">No message jobs yet.</p>
          )}
        </section>
        <div className="grid gap-8 lg:grid-cols-2">
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">Recent bookings</h2>
            <div className="rounded-xl border">
              {data.bookings.map((booking) => (
                <div
                  key={booking.id}
                  className="flex justify-between gap-3 border-b p-3 text-sm last:border-0"
                >
                  <span>
                    {artistName(booking.user_id)}
                    <small className="block text-muted-foreground">{booking.booking_date}</small>
                  </span>
                  <span>{booking.status}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">Recent billing orders</h2>
            <div className="rounded-xl border">
              {data.orders.map((order) => (
                <div
                  key={order.id}
                  className="flex justify-between gap-3 border-b p-3 text-sm last:border-0"
                >
                  <span>
                    {artistName(order.user_id)}
                    <small className="block text-muted-foreground">{date(order.created_at)}</small>
                  </span>
                  <span className="text-right">
                    {money(order.amount_paise)}
                    <small className="block text-muted-foreground">{order.status}</small>
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
