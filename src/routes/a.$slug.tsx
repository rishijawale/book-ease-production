import type { Tables } from "@/integrations/supabase/types";
import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { cloneElement, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Instagram,
  MapPin,
  Sparkles,
  Check,
  CalendarDays,
  ArrowDown,
  Clock,
  CheckCircle2,
  X,
} from "lucide-react";
import { inr, formatTime } from "@/lib/format";
import { toast } from "sonner";
import {
  artistDateKey,
  bookingError,
  publicBookingFields,
  upiPaymentLink,
} from "@/lib/booking-rules";
import { QRCodeSVG } from "qrcode.react";
import { z } from "zod";

const MAX_SERVICES = 10;
/** Amounts come back from the backend, which prices the request from the artist's saved services. */
const confirmationShape = z.object({
  services: z.array(z.object({ name: z.string(), price: z.coerce.number() })).min(1),
  total: z.coerce.number(),
  advance_due: z.coerce.number(),
  balance_after_advance: z.coerce.number(),
});
type Confirmation = z.infer<typeof confirmationShape>;

export const Route = createFileRoute("/a/$slug")({
  loader: async ({ params }) => {
    const { data: profile, error } = await supabase
      .rpc("get_public_artist_profile", { p_slug: params.slug })
      .maybeSingle();
    if (error) throw error;
    if (!profile || !profile.onboarded) throw notFound();
    const { data: statusData, error: statusError } = await supabase.rpc(
      "get_public_booking_page_status",
      { p_slug: params.slug },
    );
    if (statusError) throw statusError;
    const status = (statusData ?? {}) as { available?: boolean; reason?: string | null };
    if (status.reason === "not_found") throw notFound();
    const bookingPageActive = !!status.available;
    if (!bookingPageActive) return { profile, services: [], bookingPageActive };
    const { data: services, error: servicesError } = await supabase
      .from("services")
      .select("*")
      .eq("user_id", profile.id)
      .eq("active", true)
      .order("price_inr");
    if (servicesError) throw servicesError;
    return { profile, services: services ?? [], bookingPageActive };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `Book ${loaderData?.profile.business_name ?? "an artist"} — BookEase` },
      {
        name: "description",
        content:
          loaderData?.profile.bio ?? `Book ${loaderData?.profile.business_name} on BookEase.`,
      },
      { property: "og:title", content: `Book ${loaderData?.profile.business_name ?? "an artist"}` },
      {
        property: "og:description",
        content:
          loaderData?.profile.bio ?? `Book ${loaderData?.profile.business_name} on BookEase.`,
      },
      ...(loaderData?.profile.profile_photo_url
        ? [
            { property: "og:image", content: loaderData.profile.profile_photo_url },
            { name: "twitter:image", content: loaderData.profile.profile_photo_url },
          ]
        : []),
    ],
  }),
  notFoundComponent: () => (
    <div className="grid min-h-screen place-items-center bg-background p-6 text-center">
      <div>
        <h1 className="font-display text-4xl sm:text-5xl">Not found</h1>
        <p className="mt-2 text-muted-foreground">This booking page doesn't exist.</p>
        <Link to="/" className="mt-4 inline-flex items-center gap-1 text-primary hover:underline">
          BookEase home
        </Link>
      </div>
    </div>
  ),
  component: PublicPage,
});

function PublicPage() {
  const { bookingPageActive } = Route.useLoaderData();
  if (!bookingPageActive) return <PausedBookingPage />;
  return <ActiveBookingPage />;
}

function PausedBookingPage() {
  const { profile } = Route.useLoaderData();
  return (
    <div className="artist-booking studio-public min-h-screen bg-background">
      <header className="artist-cover studio-wine">
        <div className="relative mx-auto flex max-w-3xl flex-col items-center px-6 py-9 text-center sm:py-12">
          <Avatar className="size-24 border-4 border-[#fff9f0] shadow-lg ring-1 ring-[#f2d3ab] sm:size-28">
            <AvatarImage
              src={profile.profile_photo_url ?? undefined}
              alt=""
              className="object-cover"
            />
            <AvatarFallback className="bg-[#f6e3cc] font-display text-5xl text-[#661d3c]">
              {(profile.business_name || profile.owner_name)?.[0] || <Sparkles />}
            </AvatarFallback>
          </Avatar>
          <h1 className="mt-4 max-w-full text-4xl tracking-tight sm:text-6xl">
            {profile.business_name || profile.owner_name || "Your artist"}
          </h1>
          {profile.city && (
            <div className="mt-3 flex max-w-full flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-[#f5dabc]">
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={15} /> {profile.city}
              </span>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto grid min-h-[45vh] max-w-xl place-items-center px-4 py-12 text-center">
        <Card className="w-full rounded-3xl border-border p-6 shadow-elegant sm:p-10">
          <Sparkles className="mx-auto h-8 w-8 text-primary" />
          <h2 className="mt-3 font-display text-3xl">Online booking is paused</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {profile.business_name || profile.owner_name || "This artist"} isn't accepting online
            booking requests right now.{" "}
            {profile.instagram
              ? "You can reach out on Instagram."
              : "Please contact them directly to book an appointment."}
          </p>
          {profile.instagram && (
            <Button asChild className="mt-5 bg-gradient-primary text-primary-foreground">
              <a
                href={"https://instagram.com/" + profile.instagram}
                target="_blank"
                rel="noreferrer"
              >
                <Instagram size={15} /> @{profile.instagram}
              </a>
            </Button>
          )}
        </Card>
      </main>
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        Powered by{" "}
        <Link to="/" className="text-primary hover:underline">
          <Sparkles className="inline h-3 w-3" /> BookEase
        </Link>
      </footer>
    </div>
  );
}

function ActiveBookingPage() {
  const { profile, services } = Route.useLoaderData();
  const [selected, setSelected] = useState<Tables<"services">[]>([]);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const selectedIds = selected.map((s) => s.id);
  const selectedTotal = selected.reduce((sum, s) => sum + s.price_inr, 0);
  const toggleService = (service: Tables<"services">) => {
    const picked = selected.some((s) => s.id === service.id);
    if (!picked && selected.length >= MAX_SERVICES)
      return toast.error(`You can choose up to ${MAX_SERVICES} services in one request.`);
    setSelected(picked ? selected.filter((s) => s.id !== service.id) : [...selected, service]);
    setF((previous) => ({ ...previous, booking_time: "" }));
  };
  const [f, setF] = useState({
    client_name: "",
    client_phone: "",
    client_email: "",
    booking_date: "",
    booking_time: "",
    venue: "",
    notes: "",
    whatsapp_opt_in: false,
  });
  const [saving, setSaving] = useState(false);

  const today = artistDateKey();
  const chooseDate = (booking_date: string) =>
    setF((previous) =>
      previous.booking_date === booking_date
        ? previous
        : { ...previous, booking_date, booking_time: "" },
    );
  const slots = useQuery({
    queryKey: ["public-slots", profile.slug, selectedIds.join(","), f.booking_date],
    enabled: !!selected.length && !!f.booking_date,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_available_booking_slots_for_services", {
        p_slug: profile.slug,
        p_service_ids: selectedIds,
        p_date: f.booking_date,
      });
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const chosenSlotAvailable =
    slots.data?.some((slot) => slot.slot_time === f.booking_time) ?? false;

  const submit = async () => {
    if (!selected.length) return toast.error("Pick at least one service");
    const parsed = publicBookingFields.safeParse(f);
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    if (!chosenSlotAvailable) return toast.error("Choose an available appointment time.");
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("create_public_booking_for_services_with_reminders", {
        p_slug: profile.slug,
        p_service_ids: selectedIds,
        p_date: parsed.data.booking_date,
        p_time: parsed.data.booking_time,
        p_client_name: parsed.data.client_name,
        p_client_phone: parsed.data.client_phone,
        p_client_email: parsed.data.client_email || undefined,
        p_venue: f.venue.trim() || undefined,
        p_notes: f.notes.trim() || undefined,
        p_whatsapp_opt_in: f.whatsapp_opt_in,
      });
      if (error) throw error;
      setConfirmation(confirmationShape.parse(data));
      window.scrollTo(0, 0);
    } catch (error) {
      toast.error(bookingError(error, "Could not send your request. Try again."));
      setF((previous) => ({ ...previous, booking_time: "" }));
      await slots.refetch();
    } finally {
      setSaving(false);
    }
  };

  if (confirmation) {
    const upiLink = upiPaymentLink(
      profile.upi_id,
      profile.business_name,
      confirmation.advance_due,
      `Advance for booking on ${f.booking_date}`,
    );
    return (
      <div className="bridal-backdrop grid min-h-screen place-items-center bg-gradient-hero px-4 py-8 sm:p-6">
        <Card className="w-full max-w-md rounded-3xl border-border p-6 text-center shadow-elegant sm:p-10">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h1 className="mt-4 font-display text-3xl">
            Your booking request has been sent successfully!
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {(profile.business_name || profile.owner_name || "Your artist")} will confirm your appointment for{" "}
            {new Date(f.booking_date + "T12:00:00").toLocaleDateString("en-IN", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}{" "}
            at {formatTime(f.booking_time)} IST.
          </p>
          <div className="my-5 border-y py-4 text-left text-sm">
            <h2 className="mb-2 font-display text-xl">Selected services</h2>
            <ul className="space-y-1.5">
              {confirmation.services.map((service, index) => (
                <li key={index} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{service.name}</span>
                  <span className="shrink-0">{inr(service.price)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1.5 border-t pt-3">
              <div className="flex justify-between gap-3 font-semibold">
                <dt>Total booking amount</dt>
                <dd>{inr(confirmation.total)}</dd>
              </div>
              <div className="flex justify-between gap-3 text-primary">
                <dt>Advance amount (50%)</dt>
                <dd className="font-semibold">{inr(confirmation.advance_due)}</dd>
              </div>
              <div className="flex justify-between gap-3 text-muted-foreground">
                <dt>Remaining balance after advance</dt>
                <dd>{inr(confirmation.balance_after_advance)}</dd>
              </div>
            </dl>
          </div>
          {upiLink && (
            <section aria-labelledby="advance-title" className="rounded-2xl bg-accent p-4 text-sm">
              <h2 id="advance-title" className="font-medium">
                For faster confirmation, please make an advance payment.
              </h2>
              <div className="mx-auto mt-4 w-fit rounded-2xl bg-white p-3">
                <QRCodeSVG
                  value={upiLink}
                  size={200}
                  marginSize={1}
                  title={`UPI QR code to pay ${inr(confirmation.advance_due)} to ${profile.upi_id}`}
                />
              </div>
              <p className="mt-3 font-display text-2xl">{inr(confirmation.advance_due)}</p>
              <p className="break-all text-muted-foreground">UPI ID: {profile.upi_id}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Scan with any UPI app such as Google Pay, PhonePe, Paytm or BHIM.
              </p>
              <Button asChild className="mt-3 w-full sm:hidden">
                <a href={upiLink}>Pay {inr(confirmation.advance_due)} with a UPI app</a>
              </Button>
              <p className="mt-3 text-xs text-muted-foreground">
                Paying now is optional. Your request is already with the artist, who will mark the
                advance as received after checking the payment.
              </p>
            </section>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="artist-booking studio-public min-h-screen bg-background">
      <header className="artist-cover studio-wine">
        <div className="relative mx-auto flex max-w-3xl flex-col items-center px-6 py-9 text-center sm:py-12">
          <Avatar className="size-24 border-4 border-[#fff9f0] shadow-lg ring-1 ring-[#f2d3ab] sm:size-28">
            <AvatarImage
              src={profile.profile_photo_url ?? undefined}
              alt=""
              className="object-cover"
            />
            <AvatarFallback className="bg-[#f6e3cc] font-display text-5xl text-[#661d3c]">
              {(profile.business_name || profile.owner_name)?.[0] || <Sparkles />}
            </AvatarFallback>
          </Avatar>
          <h1 className="mt-4 max-w-full text-4xl tracking-tight sm:text-6xl">
            {profile.business_name || profile.owner_name || "Your artist"}
          </h1>
          {(profile.city || profile.instagram) && (
            <div className="mt-3 flex max-w-full flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-[#f5dabc]">
              {profile.city && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={15} /> {profile.city}
                </span>
              )}
              {profile.instagram && (
                <a
                  href={"https://instagram.com/" + profile.instagram}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:underline"
                >
                  <Instagram size={15} /> @{profile.instagram}
                </a>
              )}
            </div>
          )}
          {profile.bio && <p className="mt-4 max-w-xl text-base leading-relaxed">{profile.bio}</p>}
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-8 px-4 py-8 sm:px-8 sm:py-12 lg:grid-cols-[1.06fr_1fr] lg:gap-12">
        <section aria-labelledby="services-title">
          <h2 id="services-title" className="mb-5 text-3xl sm:text-4xl">
            Choose your services
          </h2>
          {!!services.length && (
            <p className="-mt-3 mb-4 text-sm text-muted-foreground">
              Select one or more. Tap a service again to remove it.
            </p>
          )}
          {services.length ? (
            <div className="space-y-3">
              {services.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  aria-pressed={selectedIds.includes(s.id)}
                  disabled={saving}
                  onClick={() => toggleService(s)}
                  className="artist-service group grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border bg-card p-3 text-left transition-colors hover:border-primary/50 aria-pressed:border-primary aria-pressed:bg-accent/50 sm:gap-5 sm:p-4"
                >
                  <span className="artist-swatch relative block h-24 w-20 overflow-hidden rounded-xl sm:h-32 sm:w-28">
                    {s.image_url && (
                      <img
                        loading="lazy"
                        src={s.image_url}
                        alt=""
                        className="absolute inset-0 size-full object-cover"
                        onError={(e) => {
                          e.currentTarget.hidden = true;
                        }}
                      />
                    )}
                  </span>
                  <span className="block min-w-0">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-xl leading-tight sm:text-2xl">
                        {s.name}
                      </span>
                      <span className="grid size-5 shrink-0 place-items-center rounded-md border border-input group-aria-pressed:border-primary group-aria-pressed:bg-primary">
                        {selectedIds.includes(s.id) && (
                          <Check size={14} className="text-primary-foreground" aria-hidden />
                        )}
                      </span>
                    </span>
                    {s.description && (
                      <span className="mt-1.5 block text-sm leading-relaxed text-muted-foreground">
                        {s.description}
                      </span>
                    )}
                    <span className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <strong className="font-semibold text-primary">{inr(s.price_inr)}</strong>
                      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Clock size={14} />
                        {s.duration_minutes} min
                      </span>
                    </span>
                  </span>
                </button>
              ))}
              {!!selected.length && (
                <Button variant="outline" className="mt-2 w-full lg:hidden" asChild>
                  <button
                    type="button"
                    onClick={() => document.getElementById("appointment")?.scrollIntoView()}
                  >
                    Choose date and time <ArrowDown />
                  </button>
                </Button>
              )}
            </div>
          ) : (
            <Card className="rounded-2xl p-8 text-center text-muted-foreground">
              No services listed yet.
            </Card>
          )}
        </section>
        {!!services.length && (
          <Card
            id="appointment"
            className="studio-paper min-w-0 scroll-mt-4 rounded-2xl p-5 shadow-elegant sm:p-7"
          >
            <h2 className="text-3xl">Your appointment</h2>
            <div className="mt-3 border-b pb-5 text-sm" aria-live="polite">
              {selected.length ? (
                <>
                  <ul className="space-y-2" aria-label="Selected services">
                    {selected.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-words">{s.name}</span>
                        <span className="flex shrink-0 items-center gap-2">
                          {inr(s.price_inr)}
                          <button
                            type="button"
                            disabled={saving}
                            aria-label={`Remove ${s.name}`}
                            onClick={() => toggleService(s)}
                            className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <X size={14} />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex justify-between gap-3 border-t pt-3 text-base text-primary">
                    <b>Total</b>
                    <b>{inr(selectedTotal)}</b>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {selected.reduce((sum, s) => sum + s.duration_minutes, 0)} min in total
                  </p>
                </>
              ) : (
                <span className="text-muted-foreground">
                  Choose one or more services to check availability.
                </span>
              )}
            </div>
            <fieldset disabled={saving} className="mt-5 min-w-0 space-y-5">
              <div>
                <div className="mb-3 flex items-center gap-2 font-medium">
                  <CalendarDays size={17} /> Next five days
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {Array.from({ length: 5 }, (_, i) => {
                    const date = new Date(today + "T00:00:00Z");
                    date.setUTCDate(date.getUTCDate() + i);
                    const key = artistDateKey(date);
                    return (
                      <button
                        type="button"
                        key={key}
                        aria-label={date.toLocaleDateString("en-IN", {
                          dateStyle: "full",
                          timeZone: "Asia/Kolkata",
                        })}
                        aria-pressed={f.booking_date === key}
                        onClick={() => chooseDate(key)}
                        className="flex flex-col items-center rounded-xl border py-2 text-xs hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                      >
                        {i === 0
                          ? "Today"
                          : date.toLocaleDateString("en-IN", {
                              weekday: "short",
                              timeZone: "Asia/Kolkata",
                            })}
                        <span className="font-display text-2xl">{date.getUTCDate()}</span>
                        {date.toLocaleDateString("en-IN", {
                          month: "short",
                          timeZone: "Asia/Kolkata",
                        })}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-4">
                  <F label="Appointment date *">
                    <Input
                      type="date"
                      value={f.booking_date}
                      min={today}
                      max={artistDateKey(new Date(Date.now() + 365 * 86400000))}
                      onChange={(e) => chooseDate(e.target.value)}
                    />
                  </F>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Available times · India (IST)</Label>
                {!selected.length || !f.booking_date ? (
                  <p className="text-sm text-muted-foreground">
                    Select a service and date to see appointment times.
                  </p>
                ) : slots.isPending ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    Checking availability…
                  </p>
                ) : slots.isError ? (
                  <div role="alert" className="text-sm text-destructive">
                    Online booking is temporarily unavailable.{" "}
                    <button className="underline" onClick={() => slots.refetch()}>
                      Try again
                    </button>
                  </div>
                ) : !slots.data?.length ? (
                  <p
                    role="status"
                    className="rounded-xl bg-muted p-3 text-sm text-muted-foreground"
                  >
                    No appointments available on this date. Please choose another day.
                  </p>
                ) : (
                  <div
                    className="grid grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))] gap-2"
                    aria-label="Available appointment times"
                  >
                    {slots.data.map((slot) => (
                      <Button
                        key={slot.slot_time}
                        variant={f.booking_time === slot.slot_time ? "default" : "outline"}
                        aria-pressed={f.booking_time === slot.slot_time}
                        onClick={() => setF({ ...f, booking_time: slot.slot_time })}
                      >
                        {formatTime(slot.slot_time)}
                      </Button>
                    ))}
                  </div>
                )}
                {f.booking_time && !chosenSlotAvailable && (
                  <p role="status" className="text-sm text-destructive">
                    This slot is no longer available. Choose another time.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Pending requests reserve their time until confirmed or cancelled.
                </p>
              </div>
              <h3 className="border-t pt-5 font-display text-2xl">Your details</h3>
              <F label="Your name *">
                <Input
                  maxLength={200}
                  value={f.client_name}
                  onChange={(e) => setF({ ...f, client_name: e.target.value })}
                />
              </F>
              <F label="Phone (WhatsApp) *">
                <Input
                  type="tel"
                  value={f.client_phone}
                  onChange={(e) => setF({ ...f, client_phone: e.target.value })}
                />
              </F>
              <F label="Email">
                <Input
                  type="email"
                  maxLength={254}
                  value={f.client_email}
                  onChange={(e) => setF({ ...f, client_email: e.target.value })}
                />
              </F>
              <F label="Venue">
                <Input
                  maxLength={1000}
                  value={f.venue}
                  onChange={(e) => setF({ ...f, venue: e.target.value })}
                  placeholder="Hotel / home address"
                />
              </F>
              <F label="Anything we should know?">
                <Textarea
                  rows={2}
                  maxLength={5000}
                  value={f.notes}
                  onChange={(e) => setF({ ...f, notes: e.target.value })}
                />
              </F>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3.5 text-sm transition-colors hover:border-primary/40">
                <input
                  type="checkbox"
                  checked={f.whatsapp_opt_in}
                  onChange={(e) => setF({ ...f, whatsapp_opt_in: e.target.checked })}
                  className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded accent-primary"
                />
                <span>Send me WhatsApp reminders about this appointment 24 hours and 2 hours before it starts. I can opt out by replying STOP. Optional.</span>
              </label>
              <Button
                onClick={submit}
                disabled={
                  saving ||
                  !selected.length ||
                  !chosenSlotAvailable ||
                  slots.isError ||
                  slots.isFetching
                }
                className="w-full bg-gradient-primary text-primary-foreground shadow-elegant"
              >
                {saving ? "Sending…" : "Request booking"}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                This is a booking request. You can pay an optional 50% advance on the next screen.
              </p>
            </fieldset>
          </Card>
        )}
      </main>
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        Powered by{" "}
        <Link to="/" className="text-primary hover:underline">
          <Sparkles className="inline h-3 w-3" /> BookEase
        </Link>
      </footer>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactElement<{ id?: string }> }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} className="mb-1.5 block text-sm">
        {label}
      </Label>
      {cloneElement(children, { id })}
    </div>
  );
}

