import { SupportButton } from "@/components/support-button";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Portrait, portraitIndex } from "@/components/studio-portrait";
import { studioNav as nav, StudioRail, MobileNavigation, SignOutBtn } from "@/components/app-shell";
import { PaymentDialog } from "@/components/payment-dialog";
import { BookingDialog } from "@/components/booking-dialog";
import { ClientDialog } from "./clients";
import { Badge } from "@/components/ui/badge";
import { PlanBanner } from "@/components/plan-banner";
import { useProfile } from "@/hooks/use-profile";
import { useEntitlements } from "@/hooks/use-entitlements";
import { inr, formatDate, formatTime } from "@/lib/format";
import {
  advanceSplit,
  advanceStatus,
  bookingBalance,
  bookingTotals,
  artistDateKey,
} from "@/lib/booking-rules";
import { toast } from "sonner";
import { useState, useRef, useEffect } from "react";
import type { Tables } from "@/integrations/supabase/types";
import {
  Settings,
  Bell,
  Plus,
  ArrowUpRight,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  UserPlus,
  IndianRupee,
  X,
  Menu,
  ChevronDown,
  Copy,
  ExternalLink,
  Lock,
} from "lucide-react";

type Entry = Pick<
  Tables<"bookings">,
  | "id"
  | "booking_date"
  | "booking_time"
  | "client_name"
  | "service_name"
  | "amount"
  | "advance_paid"
  | "status"
  | "venue"
>;
type Panel = Entry | "Menu" | "Notifications" | "Record payment" | "Profile";
const fmt = (date: Date, opts: Intl.DateTimeFormatOptions) =>
  date.toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
const iso = (date: Date) => date.toISOString().slice(0, 10);
const shift = (date: Date, n: number) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + n));
const monthStart = (date: Date, n = 0) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1));
const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
});

async function loadOverview(userId: string) {
  const {
    data: recent,
    count,
    error,
  } = await supabase
    .from("clients")
    .select("id,name,phone", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw error;
  // Include every outstanding balance, even for appointments outside the visible month.
  const bookings: Entry[] = [];
  for (;;) {
    const { data, error, count } = await supabase
      .from("bookings")
      .select(
        "id,booking_date,booking_time,client_name,service_name,venue,amount,advance_paid,status",
        { count: "exact" },
      )
      .eq("user_id", userId)
      .neq("status", "cancelled")
      .order("booking_date")
      .order("booking_time")
      .order("id")
      .range(bookings.length, bookings.length + 499);
    if (error) throw error;
    bookings.push(...data);
    if (!data.length || count === null || bookings.length >= count) break;
  }
  return { bookings, recent, clientCount: count ?? 0 };
}

function Earnings({ bookings, today }: { bookings: Entry[]; today: Date }) {
  const [month, setMonth] = useState(0),
    [hover, point] = useState<number | null>(null);
  const start = monthStart(today, -month),
    end = shift(monthStart(start, 1), -1);
  const current = iso(start).slice(0, 7),
    previous = iso(monthStart(start, -1)).slice(0, 7);
  const daily = Array<number>(end.getUTCDate()).fill(0);
  let last = 0,
    completed = 0;
  for (const b of bookings) {
    if (b.status !== "completed") continue;
    if (b.booking_date.startsWith(previous)) last += Number(b.amount);
    if (b.booking_date.startsWith(current)) {
      daily[Number(b.booking_date.slice(-2)) - 1] += Number(b.amount);
      completed++;
    }
  }
  const total = daily.reduce((a, b) => a + b, 0);
  const max = Math.max(1, total);
  const days = month === 0 ? today.getUTCDate() : daily.length;
  let running = 0;
  const values = daily.slice(0, days).map((amount) => (running += amount));
  const intervals = Math.max(1, days - 1);
  const ticks = Array.from(new Set([0, 1, 2, 3, 4].map((i) => Math.round((i * (days - 1)) / 4))));
  const change = last ? (100 * (total - last)) / last : null;
  const label = (i: number) => fmt(shift(start, i), { day: "numeric", month: "short" });
  const pts = values.map((v, i) => [(i * 576) / intervals, 136 - (v / max) * 119]);
  const path =
    days === 1
      ? "M0 " + pts[0][1] + "H576"
      : pts
          .map(([x, y], i) =>
            i
              ? "C" + (x - 10) + " " + pts[i - 1][1] + " " + (x - 9) + " " + y + " " + x + " " + y
              : "M0 " + y,
          )
          .join(" ");
  const num = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!total || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    let frame = 0;
    function update(t: number) {
      const fraction = Math.min(1, Math.max(0, (t - start) / 600));
      if (num.current) num.current.textContent = inr(total * (1 - (1 - fraction) ** 3));
      if (fraction < 1) frame = requestAnimationFrame(update);
    }
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [total]);
  return (
    <section className="earn">
      <div className="row">
        <Link to="/payments">Monthly earnings</Link>
        <label>
          <select
            aria-label="Earnings period"
            value={month}
            onChange={(e) => {
              setMonth(+e.target.value);
              point(null);
            }}
          >
            <option value="0">This month</option>
            <option value="1">Last month</option>
          </select>
          <ChevronDown />
        </label>
      </div>
      <div className="sum" ref={num}>
        {inr(total)}
      </div>
      <div className="trend">
        {change !== null && (
          <>
            {change > 0 && <ArrowUpRight />}
            {change.toFixed(1)}% <span>vs previous month · </span>
          </>
        )}
        <span>{completed} completed</span>
      </div>
      <div className="graph" onPointerLeave={() => point(null)}>
        <svg viewBox="0 0 576 145" preserveAspectRatio="none">
          <defs>
            <linearGradient id="gold" x2="0" y2="1">
              <stop stopColor="#ffdb95" stopOpacity=".48" />
              <stop offset="1" stopColor="#ffce93" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[25, 77, 128].map((y) => (
            <path key={y} stroke="#ffebba30" strokeDasharray="3 6" d={"M0 " + y + "H576"} />
          ))}
          <g key={current} className="curve">
            <path d={path + "V145H0Z"} fill="url(#gold)" />
            <path
              d={path}
              stroke="#ffdc9c"
              strokeWidth="3"
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
            {pts.map(
              ([x, y], i) =>
                i === (hover ?? days - 1) && (
                  <g key={i}>
                    <circle cx={x} cy={y} r="13" fill="#ffefbc40" />
                    <circle cx={x} cy={y} r="5" fill="#ffefbc" />
                  </g>
                ),
            )}
          </g>
        </svg>
        {values.map((v, i) => (
          <button
            key={i}
            aria-label={label(i) + " " + inr(daily[i]) + " earned, " + inr(v) + " month to date"}
            onFocus={() => point(i)}
            onBlur={() => point(null)}
            onPointerEnter={() => point(i)}
            onClick={() => point(i)}
            style={{
              left: (i * 100) / intervals + "%",
              width: Math.min(10, 100 / intervals) + "%",
            }}
          >
            {hover === i && (
              <b
                style={{
                  bottom: 100 - pts[i][1] / 1.45 + "%",
                  left: i < values.length / 4 ? 0 : undefined,
                  right: i > values.length * 0.75 ? 0 : undefined,
                }}
              >
                {label(i)} · {inr(daily[i])}
              </b>
            )}
          </button>
        ))}
      </div>
      <div className="ticks">
        {ticks.map((i) => (
          <span key={i}>{label(i)}</span>
        ))}
      </div>
    </section>
  );
}

function Dashboard() {
  const { data: prof } = useProfile();
  const { data: entitlement } = useEntitlements();
  const canUsePublicPage = entitlement ? entitlement.has_solo_access : true;
  const profile = prof?.profile,
    userId = prof?.user.id;
  const [now, tick] = useState(() => new Date());
  const todayKey = artistDateKey(now),
    today = new Date(todayKey + "T00:00:00Z"),
    tm = clock.format(now);
  const [chosen, choose] = useState<Date | null>(null),
    [month, view] = useState<Date | null>(null);
  const day = chosen ?? today,
    active = iso(day) === todayKey,
    first = monthStart(month ?? day);
  const [payment, setPayment] = useState<Entry | null>(null);
  const [panel, open] = useState<Panel | null>(null),
    [short, fold] = useState(false);
  const [client, showClient] = useState(false),
    [booking, edit] = useState<Tables<"bookings"> | null>(null),
    [date, create] = useState<string | null>(null);
  const [busy, wait] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const t = setInterval(() => tick(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal();
  }, [panel]);
  const {
    data: stats,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["dashboard-stats", userId, todayKey],
    enabled: !!userId,
    queryFn: () => loadOverview(userId!),
  });
  const bookings = stats?.bookings ?? [];
  const byDate = new Map<string, Entry[]>();
  for (const b of bookings) {
    if (!byDate.has(b.booking_date)) byDate.set(b.booking_date, []);
    byDate.get(b.booking_date)!.push(b);
  }
  const events = (date: Date) => byDate.get(iso(date)) ?? [];
  const schedule = events(day);
  const unpaid = bookings.filter((b) => bookingBalance(b) > 0);
  const upcoming = bookings.filter(
    (b) => b.booking_date > todayKey && (b.status === "confirmed" || b.status === "pending"),
  );
  const pending = bookings.filter((b) => b.status === "pending");
  const firstName = profile?.owner_name?.trim().split(/\s+/)[0];
  const greeting =
    Number(tm.slice(0, 2)) < 12
      ? "Good morning"
      : Number(tm.slice(0, 2)) < 17
        ? "Good afternoon"
        : "Good evening";
  const publicUrl = profile?.slug ? "/a/" + profile.slug : null;
  const copyLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(new URL(publicUrl, window.location.origin).href);
      toast.success("Booking link copied");
    } catch {
      toast.error("Could not copy the link. Open your booking page to share its address.");
    }
  };
  async function editBooking(b: Entry) {
    if (!userId || busy) return;
    wait(true);
    try {
      const { data, error } = await supabase
        .from("bookings")
        .select("*")
        .eq("user_id", userId)
        .eq("id", b.id)
        .single();
      if (error) throw error;
      open(null);
      edit(data);
    } catch {
      toast.error("Could not open this booking. Please try again.");
    } finally {
      wait(false);
    }
  }
  const reset = () => {
    choose(null);
    view(null);
    open(null);
  };
  const links = nav.map(([label, Icon, to]) => (
    <Link
      key={label}
      to={to}
      onClick={to === "/dashboard" ? reset : () => open(null)}
      aria-current={to === "/dashboard" ? "page" : undefined}
      aria-label={label}
      title={label}
    >
      <Icon />
      <span>{label}</span>
    </Link>
  ));
  const line = (a: Entry) => (
    <button key={a.id} className="line" onClick={() => open(a)}>
      <time>{a.booking_time?.slice(0, 5) || "—"}</time>
      <i />
      <Portrait i={portraitIndex(a.client_name)} />
      <span className="person">
        <strong>{a.client_name}</strong>
        <small>{a.service_name}</small>
      </span>
      <em
        className={a.status === "pending" ? "Pending" : a.status === "completed" ? "Completed" : ""}
      >
        {a.status}
      </em>
      <ChevronRight />
    </button>
  );
  const balance = (a: Entry) => (
    <button
      key={a.id}
      className="due"
      onClick={() => {
        if (panel === "Record payment") {
          open(null);
          setPayment(a);
        } else open(a);
      }}
    >
      <Portrait i={portraitIndex(a.client_name)} />
      <span>
        {a.client_name}
        <small>{formatDate(a.booking_date)}</small>
      </span>
      <strong>{inr(bookingBalance(a))}</strong>
      <ChevronRight />
    </button>
  );
  const avatar = profile?.profile_photo_url ? (
    <img className="portrait object-cover" src={profile.profile_photo_url} alt="" />
  ) : (
    <Portrait i={3} />
  );
  const calendarDays =
    Math.ceil((((first.getUTCDay() + 6) % 7) + shift(monthStart(first, 1), -1).getUTCDate()) / 7) *
    7;
  const nowIndex = schedule.findIndex((b) => !b.booking_time || b.booking_time.slice(0, 5) > tm);
  const marker = active && (
    <div className="now">
      {tm}
      <span />
      Now · IST
    </div>
  );
  return (
    <>
      <div className={"atelier" + (short ? " compact" : "")}>
        <StudioRail short={short} fold={fold} reset={reset} />
        <main>
          <header>
            <button className="menu" aria-label="Menu" onClick={() => open("Menu")}>
              <Menu />
            </button>
            <div>
              <h1>
                {greeting}
                {firstName ? ", " + firstName : ""}
              </h1>
              <p>
                {stats ? (
                  <>
                    You have{" "}
                    <b>
                      {events(today).length}{" "}
                      {events(today).length === 1 ? "appointment" : "appointments"}
                    </b>{" "}
                    today
                  </>
                ) : (
                  profile?.business_name
                )}
              </p>
            </div>
            <button
              className={"bell" + (pending.length ? " alerts" : "")}
              aria-label={"Notifications, " + pending.length + " pending bookings"}
              onClick={() => open("Notifications")}
            >
              <Bell />
            </button>
            <button className="profile" aria-label="Profile" onClick={() => open("Profile")}>
              {avatar}
              <ChevronDown />
            </button>
          </header>
          <PlanBanner />
          {isError && (
            <div role="alert">
              Your overview could not load.{" "}
              <button className="more" onClick={() => refetch()}>
                Retry
              </button>
            </div>
          )}
          {!stats && !isError && <p role="status">Loading your studio…</p>}
          {stats && (
            <>
              <div className="workspace">
                <Earnings bookings={bookings} today={today} />
                <section className="calendar">
                  <div className="row">
                    <h2>{fmt(first, { month: "long", year: "numeric" })}</h2>
                    <div>
                      {[-1, 1].map((n) => (
                        <button
                          key={n}
                          aria-label={n === 1 ? "Next month" : "Previous month"}
                          onClick={() => view(monthStart(first, n))}
                        >
                          {n === 1 ? <ChevronRight /> : <ChevronLeft />}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="dates">
                    {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
                      <small key={d}>{d}</small>
                    ))}
                    {Array.from({ length: calendarDays }, (_, i) => {
                      const d = shift(first, i - ((first.getUTCDay() + 6) % 7)),
                        n = events(d).length;
                      return (
                        <button
                          key={iso(d)}
                          aria-label={formatDate(iso(d)) + ", " + n + " appointments"}
                          aria-pressed={iso(day) === iso(d)}
                          className={
                            d.getUTCMonth() !== first.getUTCMonth()
                              ? "fade"
                              : iso(d) === todayKey
                                ? "today"
                                : ""
                          }
                          onClick={() => {
                            choose(d);
                            view(d);
                          }}
                        >
                          {d.getUTCDate()}
                          <span>
                            {Array.from({ length: Math.min(n, 3) }, (_, j) => (
                              <i key={j} />
                            ))}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
                <section className="diary">
                  <div className="row">
                    <h2>
                      {active
                        ? "Today’s timeline"
                        : fmt(day, { weekday: "short", day: "numeric", month: "short" })}
                    </h2>
                    {active && iso(first) === iso(monthStart(today)) ? (
                      <Link className="more" to="/bookings">
                        All bookings <ArrowRight />
                      </Link>
                    ) : (
                      <button onClick={reset}>
                        Today <ArrowRight />
                      </button>
                    )}
                  </div>
                  <div className="timeline" key={iso(day)}>
                    {nowIndex < 0 ? schedule.map(line) : schedule.slice(0, nowIndex).map(line)}
                    {marker}
                    {nowIndex >= 0 && schedule.slice(nowIndex).map(line)}
                    {!schedule.length && <p>No appointments scheduled for this date.</p>}
                  </div>
                  <button className="book" onClick={() => create(iso(day))}>
                    <Plus /> Book for {fmt(day, { day: "numeric", month: "short" })}
                  </button>
                </section>
                <div className="right">
                  <h2>Quick actions</h2>
                  <div className="actions">
                    <button onClick={() => create(iso(day))}>
                      <i>
                        <Plus />
                      </i>
                      New booking
                    </button>
                    <button onClick={() => showClient(true)}>
                      <i>
                        <UserPlus />
                      </i>
                      Add client
                    </button>
                    <button onClick={() => open("Record payment")}>
                      <i>
                        <IndianRupee />
                      </i>
                      Record payment
                    </button>
                  </div>
                  <section className="pending">
                    <div className="row">
                      <h2>Pending payments</h2>
                      <b>{inr(bookingTotals(bookings).pending)}</b>
                    </div>
                    {unpaid.length ? unpaid.slice(0, 3).map(balance) : <p>All balances settled.</p>}
                    {unpaid.length > 3 && (
                      <button className="more" onClick={() => open("Record payment")}>
                        View all {unpaid.length} balances
                      </button>
                    )}
                  </section>
                </div>
              </div>
              <div className="secondary">
                <section>
                  <div className="row">
                    <h2>Upcoming ({upcoming.length})</h2>
                    <Link to="/bookings">
                      All bookings <ArrowRight />
                    </Link>
                  </div>
                  {upcoming.slice(0, 5).map((b) => (
                    <button key={b.id} className="due" onClick={() => open(b)}>
                      <span>
                        {b.client_name}
                        <small>
                          {formatDate(b.booking_date)} · {formatTime(b.booking_time)} ·{" "}
                          {b.service_name}
                        </small>
                      </span>
                      <strong>{inr(b.amount)}</strong>
                      <StatusBadge status={b.status} />
                    </button>
                  ))}
                  {!upcoming.length && <p>No upcoming bookings.</p>}
                </section>
                <section>
                  <div className="row">
                    <h2>Recent clients</h2>
                    <Link to="/clients">
                      {stats.clientCount} total <ArrowRight />
                    </Link>
                  </div>
                  {stats.recent.map((c) => (
                    <Link key={c.id} to="/clients">
                      <Portrait i={portraitIndex(c.name)} />
                      <span className="person">
                        {c.name}
                        <small>{c.phone}</small>
                      </span>
                    </Link>
                  ))}
                  {!stats.recent.length && <p>No clients yet.</p>}
                </section>
              </div>
            </>
          )}
          <div className="share">
            {publicUrl && canUsePublicPage ? (
              <>
                <a href={publicUrl} target="_blank" rel="noreferrer">
                  Booking page <ExternalLink />
                </a>
                <button onClick={copyLink}>
                  <Copy /> Copy link
                </button>
              </>
            ) : publicUrl ? (
              <Link to="/pricing">
                Booking page · Solo <Lock />
              </Link>
            ) : (
              <Link to="/settings">Set up booking link</Link>
            )}
            <SupportButton />
          </div>
        </main>
        {panel && (
          <dialog
            ref={dialog}
            className="drawer"
            aria-labelledby="drawer-title"
            onCancel={() => open(null)}
          >
            <div className="row">
              <h2 id="drawer-title">{typeof panel === "string" ? panel : panel.client_name}</h2>
              <button aria-label="Close" onClick={() => open(null)}>
                <X />
              </button>
            </div>
            {typeof panel !== "string" ? (
              <>
                <Portrait i={portraitIndex(panel.client_name)} />
                <h2>{panel.service_name}</h2>
                <p>
                  <Clock3 /> {formatDate(panel.booking_date)} {formatTime(panel.booking_time)} IST ·{" "}
                  {panel.status}
                </p>
                {panel.venue && (
                  <p>
                    <MapPin /> {panel.venue}
                  </p>
                )}
                <p>
                  Balance {inr(bookingBalance(panel))} of {inr(panel.amount)}
                </p>
                <p>
                  {advanceStatus(panel)} · 50% advance is {inr(advanceSplit(panel.amount).advance)}
                </p>
                {bookingBalance(panel) > 0 && (
                  <button
                    className="submit"
                    onClick={() => {
                      open(null);
                      setPayment(panel);
                    }}
                  >
                    Record payment
                  </button>
                )}
                <button disabled={busy} onClick={() => editBooking(panel)}>
                  {busy ? "Opening…" : "Edit booking or total paid"}
                </button>
              </>
            ) : panel === "Menu" || panel === "Profile" ? (
              <>
                {links}
                <Link to="/settings">
                  <Settings />
                  Settings
                </Link>
                <SignOutBtn />
              </>
            ) : panel === "Record payment" ? (
              <>
                {unpaid.length ? (
                  <>
                    <p>Choose a booking to record a new payment.</p>
                    {unpaid.map(balance)}
                  </>
                ) : (
                  <p>No pending payments.</p>
                )}
                <Link to="/payments">
                  All payments <ArrowRight />
                </Link>
              </>
            ) : (
              <>
                {pending.length ? (
                  pending.map((b) => (
                    <button key={b.id} className="due" onClick={() => open(b)}>
                      {b.client_name} · {formatDate(b.booking_date)}
                      <ChevronRight />
                    </button>
                  ))
                ) : (
                  <p>No pending bookings.</p>
                )}
              </>
            )}
          </dialog>
        )}
      </div>
      <MobileNavigation />
      {payment && <PaymentDialog booking={payment} close={() => setPayment(null)} />}
      <BookingDialog
        open={!!date || !!booking}
        booking={booking}
        initialDate={date ?? undefined}
        onOpenChange={(v) => {
          if (!v) {
            create(null);
            edit(null);
          }
        }}
      />
      <ClientDialog open={client} onOpenChange={showClient} />
    </>
  );
}
export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — BookEase" },
      { name: "description", content: "Your studio at a glance." },
      { property: "og:title", content: "Dashboard — BookEase" },
      { property: "og:description", content: "Your studio at a glance." },
    ],
  }),
  component: Dashboard,
});

export function StatusBadge({ status }: { status: string }) {
  const m: Record<string, { c: string; l: string }> = {
    pending: { c: "bg-amber-50 text-amber-800 border-amber-200", l: "Pending" },
    confirmed: { c: "bg-blue-50 text-blue-700 border-blue-200", l: "Confirmed" },
    completed: { c: "bg-emerald-50 text-emerald-700 border-emerald-200", l: "Completed" },
    cancelled: { c: "bg-zinc-100 text-zinc-600 border-zinc-200", l: "Cancelled" },
  };
  const s = m[status] ?? m.pending;
  return (
    <Badge variant="outline" className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${s.c}`}>
      {s.l}
    </Badge>
  );
}
