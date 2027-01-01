import { InstallButton } from "@/components/install-app";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RefreshCw,
  LayoutDashboard,
  Users,
  Contact,
  CalendarDays,
  Wallet,
  CreditCard,
  MessageSquare,
  Layers,
  Ticket,
  LifeBuoy,
  Megaphone,
  Activity,
  History,
  Settings,
  ShieldCheck,
} from "lucide-react";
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

import { createElement, type ReactNode } from "react";
import { operation } from "@/lib/operations";
import { AccountRoles } from "@/components/account-roles";
import { supabase } from "@/integrations/supabase/client";
import "../-admin.css";
const icons = [
  LayoutDashboard,
  Users,
  Contact,
  CalendarDays,
  Wallet,
  CreditCard,
  MessageSquare,
  Layers,
  Ticket,
  LifeBuoy,
  Megaphone,
  Activity,
  History,
  ShieldCheck,
  Settings,
];
const sections = [
  "Overview",
  "Artists",
  "Customers",
  "Bookings",
  "Subscriptions",
  "Payments",
  "WhatsApp",
  "Plans",
  "Coupons",
  "Support",
  "Announcements",
  "Health",
  "Activity",
  "Roles",
  "Settings",
] as const;
type Page = (typeof sections)[number];
function download(title: string, rows: string[][]) {
  const csv = rows
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v ?? "")
              .replace(/^([\s]*[=+@-])/, "'$1")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv" }));
  a.download = title + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function signOutAdmin() {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return toast.error("Could not sign out. Please try again.");
  window.location.replace("/auth");
}

function AdminPage() {
  const [page, setPage] = useState<Page>("Overview");
  const [scope, setScope] = useState("");
  const [status, setStatus] = useState("");
  const [checked, check] = useState<string[]>([]);
  const [include, setInclude] = useState(false);
  const [working, setWorking] = useState(false);
  const [detail, setDetail] = useState(false);
  const { user } = Route.useRouteContext();
  const health = useQuery({
    queryKey: ["providers", user.id],
    enabled: false,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("admin-dashboard?mode=health", {
        method: "GET",
      });
      if (error || !data?.mode) throw new Error("Provider checks unavailable");
      return data as {
        mode: string;
        billing: string;
        sender: string;
        templates: { name: string; language: string; status: string }[];
      };
    },
  });
  const extra = useQuery({
    queryKey: ["operations", user.id],
    queryFn: () => operation(),
    retry: false,
  });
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
          <button className="ml-4 text-primary underline" onClick={signOutAdmin}>
            Sign out
          </button>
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
  const save = async (action: AdminAction, payload: Record<string, unknown>) => {
    if (!selected) return false;
    try {
      await mutation.mutateAsync({ artist_id: selected.id, action, payload });
      return true;
    } catch {
      return false;
    }
  };
  const x = extra.data;
  const flags = (id: string) => x?.flags?.find((f) => f.id === id);
  const person = (id: string) => x?.people.find((p) => p.id === id);
  const label = (id: string) => {
    const a = data.artists.find((a) => a.id === id);
    return a?.business_name || a?.owner_name || a?.email || id.slice(0, 8);
  };
  const match = (...v: unknown[]) =>
    v.join(" ").toLowerCase().includes(search.trim().toLowerCase());
  function go(p: Page, id = "", q = "") {
    setPage(p);
    setScope(id);
    setStatus("");
    check([]);
    setSearch(q);
    setDetail(false);
    window.scrollTo(0, 0);
  }
  function manage(id: string) {
    go("Artists", id);
    setSelectedId(id);
    setNote("");
    setReason("");
    setDays("30");
    setDetail(true);
  }
  async function refresh() {
    await Promise.all([
      overview.refetch(),
      extra.refetch(),
      queryClient.invalidateQueries({ queryKey: ["account-roles"] }),
    ]);
  }
  async function run(op: string, args: Record<string, unknown>, question?: string) {
    if (working || !x || (question && !window.confirm(question))) return;
    setWorking(true);
    try {
      await operation(op, args);
      check([]);
      await refresh();
      toast.success("Saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  const people = data.artists.filter(
    (a) =>
      (!scope || scope === a.id) &&
      match(
        a.id,
        a.business_name,
        a.owner_name,
        a.email,
        a.phone,
        a.city,
        a.slug,
        a.effective_plan,
      ),
  );
  const ids = people.map((a) => a.id);
  const fits = (id: string, ...v: unknown[]) =>
    (!scope || id === scope) && (ids.includes(id) || match(...v));
  const all = x?.appointments ?? [];
  const jobs = x?.jobs ?? data.messages;
  const real = (id: string) => include || !flags(id)?.test;
  const live = data.artists.filter((a) => real(a.id));
  const failed = jobs.filter((j) => real(j.user_id) && j.status === "failed");
  const pending = all.filter((b) => real(b.user_id) && b.status === "pending");
  const open = x?.cases?.filter((c) => c.status === "open") ?? [];
  const recent = (v?: string | null) => !!v && Date.parse(v) > Date.now() - 30 * 86400000;
  const week = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.now() + (i - 6) * 86400000).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Kolkata",
    }),
  );
  const counts = week.map(
    (d) =>
      all.filter((b) => real(b.user_id) && b.booking_date === d && b.status !== "cancelled").length,
  );
  const expiring = data.grants.filter(
    (g) =>
      !g.revoked_at &&
      Date.parse(g.expires_at) > Date.now() &&
      Date.parse(g.expires_at) < Date.now() + 604800000,
  );
  const active = data.subscriptions.filter(
    (s) => real(s.user_id) && s.status === "active" && s.cashfree_subscription_status === "ACTIVE",
  );
  const action = (name: string, fn: () => void) => (
    <button disabled={working} onClick={fn}>
      {name}
    </button>
  );
  type Entry = {
    cells: string[];
    state?: string;
    buttons?: ReactNode;
    key?: string;
    pick?: boolean;
  };
  let headers: string[] = [];
  let rows: Entry[] = [];
  switch (page) {
    case "Artists":
      headers = ["Name", "Email", "Phone", "Studio", "Plan", "Access"];
      rows = people.map((a) => ({
        cells: [
          a.owner_name || "—",
          a.email || "—",
          a.phone || "—",
          a.business_name || "—",
          a.effective_plan || "—",
          flags(a.id)?.paused ? "Paused" : flags(a.id)?.test ? "Test" : "Standard",
        ],
        state: a.effective_plan,
        buttons: action("Manage", () => manage(a.id)),
      }));
      break;
    case "Customers":
      headers = ["Customer", "Phone", "Email", "Artist", "Bookings"];
      rows = (x?.clients ?? [])
        .filter((c) => fits(c.user_id, c.name, c.phone, c.email))
        .map((c) => ({
          cells: [
            c.name,
            c.phone,
            c.email,
            label(c.user_id),
            String(all.filter((b) => b.client_id === c.id).length),
          ],
          buttons: action("History", () => go("Bookings", c.user_id, c.id)),
        }));
      break;
    case "Bookings":
      headers = ["Artist", "Customer", "Service", "Date · IST", "Amount", "Status"];
      rows = all
        .filter((b) =>
          fits(
            b.user_id,
            b.client_name,
            b.client_phone,
            b.id,
            b.client_id,
            b.service_name,
            b.booking_date,
          ),
        )
        .map((b) => {
          const args = { artist: b.user_id, id: b.id, updated_at: b.updated_at };
          return {
            key: b.id,
            pick: b.status === "cancelled" && !b.advance_paid,
            state: b.status,
            cells: [
              label(b.user_id),
              b.client_name + " · " + (b.client_phone || "—"),
              b.service_name,
              b.booking_date + " " + (b.booking_time?.slice(0, 5) || ""),
              money(b.amount * 100),
              b.status,
            ],
            buttons: ["pending", "confirmed"].includes(b.status) && (
              <>
                {b.status === "pending" &&
                  action("Confirm", () =>
                    run("confirm", args, "Confirm this booking? This may trigger notifications."),
                  )}
                {action("Move", () => {
                  const value = prompt(
                    "New date and time in India (YYYY-MM-DD HH:MM)",
                    b.booking_date + " " + (b.booking_time || "10:00").slice(0, 5),
                  );
                  if (value && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(value))
                    void run(
                      "move",
                      { ...args, value },
                      "Move " + b.client_name + " to " + value + " IST? Reminders may change.",
                    );
                  else if (value) toast.error("Use YYYY-MM-DD HH:MM");
                })}
                {action("Cancel", () =>
                  run(
                    "cancel",
                    args,
                    "Cancel " +
                      b.client_name +
                      " on " +
                      b.booking_date +
                      "? This may notify the customer.",
                  ),
                )}
              </>
            ),
          };
        });
      break;
    case "WhatsApp":
      headers = ["Artist", "Updated", "Recipient", "Message", "Status", "Error"];
      rows = jobs
        .filter((j) => fits(j.user_id, j.booking_id, j.event_type, j.error_code, j.id))
        .map((j) => ({
          key: j.id,
          state: j.status,
          pick: ["failed", "cancelled"].includes(j.status),
          cells: [
            label(j.user_id),
            date(j.updated_at),
            j.recipient_role,
            j.event_type,
            j.status,
            j.error_code || "—",
          ],
          buttons:
            j.status === "failed" &&
            j.event_type === "reminder" &&
            action("Retry", () =>
              run(
                "retry",
                { artist: j.user_id, id: j.id },
                "Queue this reminder again? Delivery may incur a WhatsApp fee.",
              ),
            ),
        }));
      break;
    case "Subscriptions":
      headers = [
        "Artist",
        "Access",
        "Billing",
        "Cashfree",
        "Trial ends",
        "Period ends",
        "Next charge",
      ];
      rows = data.subscriptions
        .filter((s) => fits(s.user_id, s.plan_id, s.status))
        .map((s) => ({
          state: s.status,
          cells: [
            label(s.user_id),
            data.artists.find((a) => a.id === s.user_id)?.effective_plan || "—",
            s.status,
            s.cashfree_subscription_status || "—",
            date(person(s.user_id)?.trial_ends_at ?? null),
            date(s.current_period_end),
            date(person(s.user_id)?.next_charge_at ?? null),
          ],
          buttons: action("Manage", () => manage(s.user_id)),
        }));
      break;
    case "Payments":
      headers = ["Artist", "Order ID", "Created", "Order amount", "Status"];
      rows = data.orders
        .filter((o) => fits(o.user_id, o.id, o.status))
        .map((o) => ({
          state: o.status,
          cells: [label(o.user_id), o.id, date(o.created_at), money(o.amount_paise), o.status],
        }));
      break;
    case "Plans":
      headers = ["Plan", "Price", "Available", "Features"];
      rows = (x?.plans ?? [])
        .filter((p) => match(p.name))
        .map((p) => ({
          buttons:
            p.id.startsWith("solo_") &&
            action("Change price", () => {
              const value = prompt(
                "New price in whole rupees for new subscriptions only",
                String(p.price_paise / 100),
              );
              if (value && /^\d{1,5}$/.test(value) && Number(value) > 0)
                void run(
                  "price",
                  { plan: p.id, value, previous: p.price_paise },
                  "Publish ₹" +
                    value +
                    " for new " +
                    p.name +
                    " subscriptions? Existing mandates keep their price.",
                );
              else if (value) toast.error("Enter a whole amount between ₹1 and ₹99,999");
            }),
          cells: [
            p.name,
            money(p.price_paise),
            p.active ? "Yes" : "No",
            Object.keys(p.features)
              .filter((k) => p.features[k] === true)
              .join(", ")
              .replaceAll("_", " "),
          ],
        }));
      break;
    case "Coupons":
      headers = ["Solo code", "Free days", "Redeemed", "Expires", "Status"];
      rows = (x?.codes ?? [])
        .filter((c) => match(c.code))
        .map((c) => ({
          cells: [
            c.code,
            String(c.days),
            c.used + " / " + c.cap,
            date(c.expires),
            !c.enabled
              ? "Disabled"
              : Date.parse(c.expires) < Date.now()
                ? "Expired"
                : c.used >= c.cap
                  ? "Used up"
                  : "Available",
          ],
          buttons:
            c.enabled &&
            action("Disable", () => run("disable", { value: c.code }, "Disable " + c.code + "?")),
        }));
      break;
    case "Support":
      headers = ["Artist", "Opened", "Request", "Status", "Reply"];
      rows = (x?.cases ?? [])
        .filter((t) => fits(t.user_id, t.body))
        .map((t) => ({
          cells: [label(t.user_id), date(t.created_at), t.body, t.status, t.reply],
          state: t.status,
          buttons:
            t.status === "open" &&
            action("Reply", () => {
              const value = prompt("Reply in the artist’s Settings and close request");
              if (value)
                void run(
                  "case",
                  { value, id: t.id, artist: t.user_id },
                  "Publish this reply to " + label(t.user_id) + "?",
                );
            }),
        }));
      break;
    case "Activity":
      headers = ["When", "Artist", "Action", "Details"];
      rows = data.activity
        .filter((a) => fits(a.artist_id, a.action))
        .map((a) => ({
          cells: [
            date(a.created_at),
            label(a.artist_id),
            a.action.replaceAll("_", " "),
            JSON.stringify(a.details),
          ],
        }));
      break;
  }
  const visible = rows.filter((r) => !status || r.state === status);
  const picked = visible.filter((r) => r.key && checked.includes(r.key));
  const toggle = (name: string, op: string, on: boolean, artist?: string) =>
    action(name + " · " + (on ? "On" : "Off"), () =>
      run(
        op,
        { value: String(!on), artist },
        (on ? "Turn off " : "Turn on ") +
          name +
          (artist ? " for " + label(artist) : " across BookEase") +
          "?",
      ),
    );
  const table = headers.length > 0 && !detail && (
    <>
      <div className="filters">
        <input
          type="search"
          placeholder={"Search " + page.toLowerCase()}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            check([]);
          }}
        />
        {!["Plans", "Coupons"].includes(page) && (
          <select aria-label="Artist" value={scope} onChange={(e) => go(page, e.target.value)}>
            <option value="">All artists</option>
            {data.artists.map((a) => (
              <option key={a.id} value={a.id}>
                {label(a.id)}
              </option>
            ))}
          </select>
        )}
        {rows.some((r) => r.state) && (
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              check([]);
            }}
          >
            <option value="">All statuses</option>
            {Array.from(new Set(rows.map((r) => r.state)))
              .filter(Boolean)
              .map((v) => (
                <option key={v}>{v}</option>
              ))}
          </select>
        )}
        {!!visible.length &&
          action("Export CSV", () => download(page, [headers, ...visible.map((r) => r.cells)]))}
      </div>
      {["Bookings", "WhatsApp"].includes(page) && (
        <p>
          {scope
            ? "Select up to 100 cancelled unpaid bookings or failed and cancelled logs to delete."
            : "Choose an artist to enable cleanup."}
        </p>
      )}
      {picked.length > 0 &&
        action("Delete selected (" + picked.length + ")", () => {
          const value = prompt(
            "Permanently delete these records for " +
              label(scope) +
              "?\n" +
              picked.map((r) => r.cells.slice(1, 5).join(" · ")).join("\n") +
              "\nType DELETE " +
              picked.length,
          );
          if (value)
            void run(page === "Bookings" ? "delete_bookings" : "clear_logs", {
              artist: scope,
              ids: picked.map((r) => r.key),
              value,
            });
        })}
      <div className="sheet">
        <p className="record-count">{visible.length} shown</p>
        <table>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h}>{h}</th>
              ))}
              <th>{visible.length} shown</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) => (
              <tr key={r.key || i}>
                {r.cells.map((v, k) => (
                  <td key={k} data-label={headers[k]}>
                    <span>
                      {k === 0 && scope && r.pick && r.key && (
                        <input
                          aria-label={"Select " + r.cells.join(" ")}
                          type="checkbox"
                          checked={checked.includes(r.key)}
                          onChange={(e) =>
                            check(
                              e.target.checked
                                ? [...checked, r.key!]
                                : checked.filter((id) => id !== r.key),
                            )
                          }
                        />
                      )}{" "}
                      {page === "Bookings" && headers[k] === "Status" ? (
                        <span
                          data-booking-state={v}
                          className="inline-flex rounded-md border px-2 py-1 text-xs font-semibold capitalize"
                        >
                          {v}
                        </span>
                      ) : (
                        v || "—"
                      )}
                    </span>
                  </td>
                ))}
                <td>{r.buttons}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <p className="p-8">No matching records.</p>}
      </div>
    </>
  );
  return (
    <main className="ops">
      <nav aria-label="Administration">
        <strong>BookEase</strong>
        <small>Administration</small>
        <select
          aria-label="Admin section"
          value={page}
          onChange={(e) => go(e.target.value as Page)}
        >
          {sections.map((p) => (
            <option key={p} value={p}>
              {p}
              {p === "Support" && open.length ? " (" + open.length + ")" : ""}
            </option>
          ))}
        </select>
        {sections.map((p, i) => (
          <button key={p} aria-current={page === p ? "page" : undefined} onClick={() => go(p)}>
            {createElement(icons[i], { size: 16 })}
            {p}
            {p === "Support" && open.length > 0 && <b>{open.length}</b>}
          </button>
        ))}
        <button className="admin-sign-out" onClick={signOutAdmin}>
          Sign out
        </button>
      </nav>
      <article>
        <header>
          <div>
            <small>Workspace / {page}</small>
            <h1>{detail && selected ? label(selected.id) : page}</h1>
          </div>
          <button disabled={overview.isFetching} onClick={refresh}>
            <RefreshCw size={14} /> Refresh
          </button>
        </header>
        {extra.isError && (
          <div role="alert">
            Extended controls unavailable. Refresh to retry. Only the original overview is
            available.
          </div>
        )}
        {extra.isLoading && <p>Loading operations…</p>}
        {page === "Overview" && (
          <>
            <form
              className="filters"
              onSubmit={(e) => {
                e.preventDefault();
                go(
                  all.some((b) =>
                    [b.id, b.client_phone, b.client_name].some((v) =>
                      v?.toLowerCase().includes(search.toLowerCase()),
                    ),
                  ) && search
                    ? "Bookings"
                    : "Artists",
                  "",
                  search,
                );
              }}
            >
              <input
                className="grow"
                placeholder="Find an artist, email, phone or booking ID"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button>Search</button>
            </form>
            <label>
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => setInclude(e.target.checked)}
              />{" "}
              Include test accounts in metrics
            </label>
            <div className="metrics">
              {(
                [
                  ["Artists", live.length, "Artists"],
                  [
                    "Signed in · 30 days",
                    live.filter((a) => recent(person(a.id)?.last_sign_in_at)).length,
                    "Artists",
                  ],
                  ["New · 30 days", live.filter((a) => recent(a.created_at)).length, "Artists"],
                  ["Paid subscriptions", active.length, "Subscriptions"],
                ] as const
              ).map(([name, value, p]) => (
                <button key={name} onClick={() => go(p)}>
                  {name}
                  <strong>{value}</strong>
                </button>
              ))}
            </div>
            <section>
              <h2>Recorded subscription charges · 30 days</h2>
              <strong>
                {x
                  ? money(
                      (x.charges ?? [])
                        .filter((c) => real(c.user_id))
                        .reduce((s, c) => s + c.paise, 0),
                    )
                  : "Unavailable"}
              </strong>
              <p>
                Gross successful charge events linked to orders, before refunds. May include sandbox
                payments.
              </p>
            </section>
            <div className="split">
              <section>
                <h2>Appointments</h2>
                <p>Last seven days · excluding cancellations</p>
                <div className="bars">
                  {counts.map((n, i) => (
                    <div key={i}>
                      {n}
                      <div style={{ height: 3 + (110 * n) / Math.max(1, ...counts) }} />
                      {week[i].slice(5)}
                    </div>
                  ))}
                </div>
              </section>
              <section>
                <h2>Needs attention</h2>
                {(
                  [
                    ["Pending bookings", pending.length, "Bookings", "pending"],
                    ["Failed WhatsApp jobs", failed.length, "WhatsApp", "failed"],
                    ["Open requests", open.length, "Support", "open"],
                    [
                      "Failed orders",
                      data.orders.filter((o) => o.status === "failed").length,
                      "Payments",
                      "failed",
                    ],
                    ["Solo grants ending this week", expiring.length, "Subscriptions", ""],
                  ] as const
                ).map(([name, n, p, f]) => (
                  <button
                    className="line"
                    key={name}
                    onClick={() => {
                      go(p);
                      setStatus(f);
                    }}
                  >
                    {name}
                    <b>{n} →</b>
                  </button>
                ))}
              </section>
            </div>
            <section>
              <h2>Artist directory</h2>
              {data.artists.slice(0, 6).map((a) => (
                <button key={a.id} className="line" onClick={() => manage(a.id)}>
                  {label(a.id)} {flags(a.id)?.test ? " · Test" : ""}
                  <span>{a.effective_plan} →</span>
                </button>
              ))}
            </section>
          </>
        )}
        {page === "Coupons" && (
          <section>
            <h2>Offer free Solo days</h2>
            <p>
              Each artist can redeem a code once in Settings. Existing Solo access cannot be
              stacked.
            </p>
            <form
              className="filters"
              onSubmit={(e) => {
                e.preventDefault();
                void run(
                  "coupon",
                  Object.fromEntries(new FormData(e.currentTarget)),
                  "Activate this Solo code?",
                );
              }}
            >
              <input name="value" required pattern="[A-Za-z0-9_]{4,32}" placeholder="Code" />
              <label>
                Days <input type="number" name="days" min="1" max="365" required defaultValue="7" />
              </label>
              <label>
                Uses{" "}
                <input type="number" name="cap" min="1" max="10000" required defaultValue="10" />
              </label>
              <label>
                Expires <input type="date" name="expires" required min={week[6]} />
              </label>
              <button>Create code</button>
            </form>
          </section>
        )}
        {page === "Announcements" && x && (
          <section>
            <h2>Studio banner</h2>
            <form
              key={x.config.notice}
              onSubmit={(e) => {
                e.preventDefault();
                void run(
                  "notice",
                  { value: new FormData(e.currentTarget).get("notice") },
                  "Update the notice for every signed-in studio?",
                );
              }}
            >
              <textarea
                name="notice"
                defaultValue={x.config.notice}
                maxLength={500}
                placeholder="Leave blank to remove the notice"
              />
              <button>Publish changes</button>
            </form>
          </section>
        )}
        {page === "Settings" && <InstallButton />}
        {page === "Settings" && x && (
          <section>
            <h2>Studio controls</h2>
            <p>
              Maintenance pauses the signed-in studio interface. Public booking pages and scheduled
              jobs continue.
            </p>
            {toggle("Maintenance", "maintenance", x.config.maintenance)}
            {toggle("New support requests", "support", x.config.support)}
            {toggle("Code redemption", "promos", x.config.promos)}
          </section>
        )}
        {page === "Health" && (
          <section>
            <h2>Service checks</h2>
            <p>Admin API responded at {date(data.generated_at)}</p>
            <p>Database console · {x ? "Connected" : "Unavailable"}</p>
            <p>
              WhatsApp · {jobs.filter((j) => j.status === "failed").length} failed jobs. Latest
              activity {date(jobs[0]?.updated_at ?? null)}
            </p>
            <p>
              Cashfree · {data.orders.length} recent local orders. Latest update{" "}
              {date(data.orders[0]?.created_at ?? null)}
            </p>
            <button disabled={health.isFetching} onClick={() => health.refetch()}>
              {health.isFetching ? "Checking…" : "Check Meta and Cashfree"}
            </button>
            {health.isError && <p>Provider checks unavailable</p>}
            {health.data && (
              <>
                <p>
                  Cashfree ({health.data.mode}) · {health.data.billing}
                </p>
                <p>WhatsApp sender name · {health.data.sender}</p>
                <h2>Meta templates</h2>
                {health.data.templates.map((t) => (
                  <p key={t.name + t.language}>
                    {t.name} · {t.language} · {t.status}
                  </p>
                ))}
                {!health.data.templates.length && <p>No template results available</p>}
              </>
            )}
          </section>
        )}
        {page === "Roles" && <AccountRoles actor={user.id} refresh={refresh} />}
        {table}
        {detail && selected && (
          <>
            <div className="filters">
              {action("← All artists", () => go("Artists"))}
              {(["Bookings", "Customers", "Payments", "WhatsApp", "Activity"] as const).map((p) => (
                <button key={p} onClick={() => go(p, selected.id)}>
                  {p}
                </button>
              ))}
            </div>
            <section>
              <h2>{selected.owner_name}</h2>
              <p>
                {selected.email} · {selected.phone || "No phone"} · {selected.effective_plan}
              </p>
              {x && (
                <>
                  {toggle("Test account", "test", !!flags(selected.id)?.test, selected.id)}
                  {toggle(
                    "Pause studio interface",
                    "pause",
                    !!flags(selected.id)?.paused,
                    selected.id,
                  )}
                  {toggle("Reminders", "reminders", !!person(selected.id)?.reminders, selected.id)}
                  {selected.id !== user.id &&
                    !flags(selected.id)?.test &&
                    selected.email &&
                    action("Delete empty account", async () => {
                      const value = prompt(
                        "Permanently remove " +
                          label(selected.id) +
                          " and associated settings and notes? Accounts with bookings, clients, services, support tickets, files or billing history are protected. Type " +
                          selected.email +
                          " to confirm.",
                      );
                      if (value === selected.email) {
                        await run("delete_artist", { artist: selected.id, value });
                        go("Artists");
                      }
                    })}
                  {action("Extend trial", () => {
                    const value = prompt("Extra trial days (1–90)");
                    if (value)
                      void run(
                        "trial",
                        { artist: selected.id, value },
                        "Add " + value + " trial days?",
                      );
                  })}
                </>
              )}
            </section>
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
          </>
        )}
        <footer>
          Updated {date(data.generated_at)} · Latest 1,000 bookings, customers and jobs · 100
          artists · 50 orders and activity entries
        </footer>
      </article>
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
