import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useProfile } from "@/hooks/use-profile";
import { getAdminOverview, manageArtist, type AdminAction } from "@/lib/admin";

export const Route = createFileRoute("/_authenticated/admin")({ component: AdminPage });

const date = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
    : "—";
const money = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function AdminPage() {
  const { data: account } = useProfile();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [days, setDays] = useState("30");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const overview = useQuery({
    queryKey: ["admin-overview", account?.user?.id],
    queryFn: getAdminOverview,
    enabled: !!account?.user?.id,
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: manageArtist,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
      toast.success("Change saved");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  if (overview.isError)
    return (
      <main className="min-h-screen bg-background px-5 py-12 text-foreground">
        <div className="mx-auto max-w-4xl">
          <h1 className="text-2xl font-semibold">Admin panel unavailable</h1>
          <p className="mt-2 text-muted-foreground">
            We could not load admin data for this session. Check that you are signed in with an
            operator account, then try again.
          </p>
          <button className="mt-5 rounded-lg border px-4 py-2" onClick={() => overview.refetch()}>
            Try again
          </button>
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
  const selected = data.artists.find((row) => row.id === selectedId) ?? data.artists[0];
  const grant = data.grants.find((row) => row.user_id === selected?.id);
  const grantActive = !!grant && !grant.revoked_at && new Date(grant.expires_at) > new Date();
  const selectedPlan = data.subscriptions.find((row) => row.user_id === selected?.id);
  const filteredArtists = data.artists.filter((row) =>
    [row.business_name, row.owner_name, row.email, row.phone, row.city, row.slug]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase().trim()),
  );
  const save = async (action: AdminAction, payload: Record<string, unknown>) => {
    if (!selected) return false;
    try {
      await mutation.mutateAsync({ artist_id: selected.id, action, payload });
      return true;
    } catch {
      return false;
    }
  };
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
              <h1 className="text-3xl font-semibold">BookEase operations</h1>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Artist support, complimentary access and delivery health · refreshed{" "}
              {date(data.generated_at)}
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
            ["WhatsApp failures", data.messages.filter((row) => row.status === "failed").length],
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
          <input
            aria-label="Search artists"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search studio, name, email, phone, city or booking page"
            className="w-full rounded-lg border bg-card px-4 py-3 text-sm sm:max-w-md"
          />
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="p-3">Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Phone</th>
                  <th className="p-3">Studio</th>
                  <th className="p-3">Booking page</th>
                  <th className="p-3">Billing status</th>
                  <th className="p-3">Plan</th>
                  <th className="p-3">Manage</th>
                </tr>
              </thead>
              <tbody>
                {filteredArtists.map((artist) => {
                  const plan = data.subscriptions.find((row) => row.user_id === artist.id);
                  return (
                    <tr
                      key={artist.id}
                      className={selected?.id === artist.id ? "border-t bg-primary/5" : "border-t"}
                    >
                      <td className="p-3 font-medium">{artist.owner_name ?? "—"}</td>
                      <td className="p-3">{artist.email ?? "—"}</td>
                      <td className="p-3">{artist.phone ?? "—"}</td>
                      <td className="p-3">{artist.business_name ?? "Unnamed studio"}</td>
                      <td className="p-3">{artist.slug ? `/a/${artist.slug}` : "—"}</td>
                      <td className="p-3">{plan?.status ?? "No record"}</td>
                      <td className="p-3">{artist.effective_plan ?? "Unknown"}</td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => setSelectedId(artist.id)}
                          className="text-primary underline"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!filteredArtists.length && (
            <p className="text-sm text-muted-foreground">No artists match your search.</p>
          )}
        </section>
        {selected && (
          <section
            className="space-y-4 rounded-xl border bg-card p-5"
            aria-label="Selected artist controls"
          >
            <div>
              <h2 className="text-xl font-semibold">
                Manage {selected.business_name || selected.owner_name || "artist"}
              </h2>
              <p className="text-sm text-muted-foreground">
                {selected.city || "City not set"} · Cashfree:{" "}
                {selectedPlan?.cashfree_subscription_status || "No status"}
                {selected.slug && (
                  <>
                    {" "}
                    ·{" "}
                    <a
                      className="text-primary underline"
                      href={`/a/${selected.slug}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open booking page
                    </a>
                  </>
                )}
              </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              {(
                [
                  ["business_name", "Studio name", selected.business_name],
                  ["owner_name", "Owner name", selected.owner_name],
                  ["city", "City", selected.city],
                ] as const
              ).map(([action, label, value]) => (
                <ProfileEditor
                  key={`${selected.id}-${action}`}
                  label={label}
                  initial={value || ""}
                  busy={mutation.isPending}
                  save={(next) => save(action, { value: next })}
                />
              ))}
            </div>
            <div className="grid gap-5 border-t pt-5 lg:grid-cols-2">
              <div>
                <h3 className="font-semibold">Complimentary Solo access</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Grants BookEase features for a limited period. It does not create or modify a
                  Cashfree subscription.
                </p>
                <p className="mt-2 text-sm">
                  {grantActive
                    ? `Active until ${date(grant?.expires_at || null)} · ${grant?.reason}`
                    : "No active complimentary grant"}
                </p>
                <form
                  className="mt-3 space-y-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const ok = await save(
                      grantActive ? "revoke_solo" : "grant_solo",
                      grantActive ? { reason } : { days: Number(days), reason },
                    );
                    if (ok) setReason("");
                  }}
                >
                  {!grantActive && (
                    <label className="block text-xs">
                      Duration in days (1–365)
                      <input
                        type="number"
                        min="1"
                        max="365"
                        required
                        value={days}
                        onChange={(event) => setDays(event.target.value)}
                        className="mt-1 block w-32 rounded-lg border bg-background p-2 text-sm"
                      />
                    </label>
                  )}
                  <label className="block text-xs">
                    Reason
                    <input
                      required
                      minLength={8}
                      maxLength={500}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Explain this change"
                      className="mt-1 block w-full rounded-lg border bg-background p-2 text-sm"
                    />
                  </label>
                  <button
                    disabled={mutation.isPending}
                    className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50"
                  >
                    {grantActive ? "Revoke complimentary access" : "Grant complimentary Solo"}
                  </button>
                </form>
              </div>
              <div>
                <h3 className="font-semibold">Internal support notes</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Visible to BookEase operators only.
                </p>
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (await save("add_note", { body: note })) setNote("");
                  }}
                >
                  <input
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    required
                    minLength={2}
                    maxLength={1000}
                    placeholder="Add a support note"
                    className="min-w-0 flex-1 rounded-lg border bg-background p-2 text-sm"
                  />
                  <button
                    disabled={mutation.isPending}
                    className="rounded-lg border px-4 text-sm disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
                <div className="mt-3 max-h-40 space-y-2 overflow-y-auto">
                  {data.notes
                    .filter((row) => row.artist_id === selected.id)
                    .map((row) => (
                      <p key={row.id} className="rounded-lg bg-muted p-2 text-sm">
                        {row.body}
                        <small className="block text-muted-foreground">
                          {date(row.created_at)}
                        </small>
                      </p>
                    ))}
                </div>
              </div>
            </div>
          </section>
        )}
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
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Recent admin activity</h2>
          <div className="rounded-xl border">
            {data.activity.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap justify-between gap-2 border-b p-3 text-sm last:border-0"
              >
                <span>
                  {artistName(row.artist_id)} · {row.action.replaceAll("_", " ")}
                </span>
                <span className="text-muted-foreground">{date(row.created_at)}</span>
              </div>
            ))}
            {!data.activity.length && (
              <p className="p-3 text-sm text-muted-foreground">No operator changes yet.</p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function ProfileEditor({
  label,
  initial,
  busy,
  save,
}: {
  label: string;
  initial: string;
  busy: boolean;
  save: (value: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        await save(value);
      }}
    >
      <label className="block text-xs">
        {label}
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          required
          minLength={2}
          maxLength={120}
          className="mt-1 block w-full rounded-lg border bg-background p-2 text-sm"
        />
      </label>
      <button
        disabled={busy || value.trim() === initial}
        className="mt-2 rounded-lg border px-3 py-1.5 text-xs disabled:opacity-40"
      >
        Save
      </button>
    </form>
  );
}
