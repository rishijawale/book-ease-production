import type { Tables } from "@/integrations/supabase/types";
import { Link } from "@tanstack/react-router";
import { cloneElement, isValidElement, useEffect, useId, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useEntitlements } from "@/hooks/use-entitlements";

import { currentUserId } from "@/lib/current-user";
import {
  advanceSplit,
  bookingFields,
  bookingError,
  artistDateKey,
  serviceSelection,
} from "@/lib/booking-rules";

const MAX_SERVICES = 10;
import { inr } from "@/lib/format";

export const DEFAULT_SERVICES = [
  "Bridal Makeup",
  "Party Makeup",
  "Engagement",
  "Reception",
  "Haldi",
  "Mehendi",
];

export function BookingDialog({
  open,
  onOpenChange,
  booking,
  initialDate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialDate?: string;
  booking?: Tables<"bookings"> | null;
}) {
  const qc = useQueryClient();
  const { data: entitlement } = useEntitlements();
  const canUseSolo = entitlement ? entitlement.has_solo_access : true;
  const {
    data: services,
    isError: servicesError,
    refetch: reloadServices,
  } = useQuery({
    queryKey: ["services-list"],
    queryFn: async () => {
      const userId = await currentUserId();
      const { data, error } = await supabase
        .from("services")
        .select("id,name,price_inr,duration_minutes,active")
        .eq("user_id", userId)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: open,
  });
  // Services a customer picked online; several can sit under one booking.
  const { data: bookedServices, isFetching: bookedServicesFetching } = useQuery({
    queryKey: ["booking-services", booking?.id],
    enabled: open && !!booking?.id,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_services")
        .select("id,service_id,service_name,price_inr,duration_minutes")
        .eq("booking_id", booking!.id)
        .order("position");
      if (error) throw error;
      return data ?? [];
    },
  });
  const bookingSupport = useQuery({
    queryKey: ["secure-booking-support"],
    enabled: open,
    retry: false,
    queryFn: async () => {
      const { error } = await supabase.rpc("get_available_booking_slots", {
        p_slug: "",
        p_service_id: "00000000-0000-0000-0000-000000000000",
        p_date: artistDateKey(),
      });
      if (error) throw error;
      return true;
    },
  });
  const [f, setF] = useState({
    id: undefined as string | undefined,
    client_name: "",
    client_phone: "",
    client_email: "",
    service_name: "Bridal Makeup",
    service_id: null as string | null,
    booking_date: initialDate ?? artistDateKey(),
    booking_time: "10:00",
    venue: "",
    amount: "0",
    advance_paid: "0",
    status: "pending",
    notes: "",
    duration_minutes: "60",
  });
  const [saving, setSaving] = useState(false);
  const freeRemaining = !canUseSolo && entitlement ? (entitlement.bookings_remaining ?? 0) : null;
  const freeBookingLimitReached = !canUseSolo && !f.id && freeRemaining === 0;
  // Ticked services from the artist's menu; the saved list is only rewritten when this changes.
  const [picked, setPicked] = useState<string[]>([]);
  const [startPicked, setStartPicked] = useState<string[]>([]);
  const loadedFor = useRef<string | null>(null);
  const servicesLoading = !!booking?.id && (!bookedServices || bookedServicesFetching);
  // Lines whose service was later deleted from the menu stay on the booking as they were booked.
  const keptLines = booking?.id ? (bookedServices ?? []).filter((line) => !line.service_id) : [];

  useEffect(() => {
    if (!open) {
      loadedFor.current = null;
      return;
    }
    const key = booking?.id ?? "new";
    if (loadedFor.current === key) return;
    if (booking?.id && (!bookedServices || bookedServicesFetching)) return;
    loadedFor.current = key;
    const saved = booking?.id ? (bookedServices ?? []) : [];
    const start = saved.length
      ? saved.flatMap((line) => (line.service_id ? [line.service_id] : []))
      : booking?.service_id
        ? [booking.service_id]
        : [];
    setPicked(start);
    setStartPicked(start);
  }, [open, booking, bookedServices, bookedServicesFetching]);

  const linePrice = (serviceId: string) =>
    (booking?.id ? bookedServices : undefined)?.find((line) => line.service_id === serviceId)
      ?.price_inr ?? services?.find((service) => service.id === serviceId)?.price_inr;
  const toggleService = (serviceId: string) => {
    const next = picked.includes(serviceId)
      ? picked.filter((id) => id !== serviceId)
      : [...picked, serviceId];
    if (next.length > MAX_SERVICES)
      return toast.error(`A booking can hold up to ${MAX_SERVICES} services.`);
    setPicked(next);
    const lines = [
      ...next.flatMap((id) => {
        const saved = (booking?.id ? bookedServices : undefined)?.find(
          (line) => line.service_id === id,
        );
        if (saved)
          return [
            {
              name: saved.service_name,
              price: saved.price_inr,
              duration: saved.duration_minutes,
            },
          ];
        const service = services?.find((item) => item.id === id);
        return service
          ? [{ name: service.name, price: service.price_inr, duration: service.duration_minutes }]
          : [];
      }),
      ...keptLines.map((line) => ({
        name: line.service_name,
        price: line.price_inr,
        duration: line.duration_minutes,
      })),
    ];
    if (!lines.length)
      return setF({ ...f, service_id: null, service_name: DEFAULT_SERVICES[0] ?? "Bridal Makeup" });
    const combined = serviceSelection(lines);
    setF({
      ...f,
      service_id: next[0] ?? null,
      service_name: combined.service_name,
      amount: String(combined.amount),
      duration_minutes: String(combined.duration_minutes),
    });
  };

  useEffect(() => {
    if (booking) {
      setF({
        id: booking.id,
        client_name: booking.client_name ?? "",
        client_phone: booking.client_phone ?? "",
        client_email: booking.client_email ?? "",
        service_name: booking.service_name ?? "Bridal Makeup",
        service_id: booking.service_id ?? null,
        booking_date: booking.booking_date ?? artistDateKey(),
        booking_time: booking.booking_time?.slice(0, 5) ?? "10:00",
        venue: booking.venue ?? "",
        amount: String(booking.amount ?? 0),
        advance_paid: String(booking.advance_paid ?? 0),
        status: booking.status ?? "pending",
        notes: booking.notes ?? "",
        duration_minutes: String(booking.duration_minutes ?? 60),
      });
    } else if (open) {
      setF({
        id: undefined,
        client_name: "",
        client_phone: "",
        client_email: "",
        service_name: "Bridal Makeup",
        service_id: null,
        booking_date: initialDate ?? artistDateKey(),
        booking_time: "10:00",
        venue: "",
        amount: "0",
        advance_paid: "0",
        status: "pending",
        notes: "",
        duration_minutes: "60",
      });
    }
  }, [booking, open, initialDate]);

  const save = async () => {
    if (!bookingSupport.data)
      return toast.error(
        "Appointment changes are temporarily unavailable. Please try again later.",
      );
    // Legacy contact details must not prevent cancellation or notes/payment edits.
    const unchangedPhone = !!booking && f.client_phone === (booking.client_phone ?? "");
    const unchangedEmail = !!booking && f.client_email === (booking.client_email ?? "");
    const parsed = bookingFields.safeParse({
      ...f,
      client_phone: unchangedPhone ? "" : f.client_phone,
      client_email: unchangedEmail ? "" : f.client_email,
    });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    if (
      !Number.isInteger(Number(f.duration_minutes)) ||
      Number(f.duration_minutes) < 15 ||
      Number(f.duration_minutes) > 1440
    )
      return toast.error("Duration must be between 15 and 1440 minutes.");
    setSaving(true);
    try {
      const userId = await currentUserId();
      let clientId: string | null = unchangedPhone ? (booking?.client_id ?? null) : null;
      if (parsed.data.client_phone) {
        const { data: existing, error } = await supabase
          .from("clients")
          .select("id")
          .eq("user_id", userId)
          .eq("phone", parsed.data.client_phone)
          .maybeSingle();
        if (error) throw error;
        if (existing) clientId = existing.id;
        else {
          const { data: created, error: createError } = await supabase
            .from("clients")
            .insert({
              user_id: userId,
              name: parsed.data.client_name,
              phone: parsed.data.client_phone,
              email: parsed.data.client_email || null,
            })
            .select("id")
            .single();
          if (createError) throw createError;
          clientId = created.id;
        }
      }
      const payload = {
        user_id: userId,
        client_id: clientId,
        service_id: f.service_id,
        duration_minutes: Number(f.duration_minutes),
        ...parsed.data,
        client_phone: unchangedPhone ? booking!.client_phone : parsed.data.client_phone || null,
        client_email: unchangedEmail ? booking!.client_email : parsed.data.client_email || null,
        service_name: f.service_name,
        venue: f.venue.trim() || null,
        status: f.status as "pending" | "confirmed" | "completed" | "cancelled",
        notes: f.notes.trim() || null,
      };
      const query = f.id
        ? supabase
            .from("bookings")
            .update(payload)
            .eq("id", f.id)
            .eq("user_id", userId)
            .eq("advance_paid", booking!.advance_paid)
        : supabase.from("bookings").insert(payload);
      const { data, error } = await query.select("id").maybeSingle();
      if (error) throw error;
      if (!data) {
        await qc.invalidateQueries();
        return toast.error("Booking changed. Reopen it to review the latest payment.");
      }
      if (picked.join() !== startPicked.join()) {
        const { error: servicesSaveError } = await supabase.rpc("set_booking_services", {
          p_booking_id: data.id,
          p_service_ids: picked,
        });
        if (servicesSaveError) {
          await qc.invalidateQueries();
          onOpenChange(false);
          return toast.error(
            "The booking was saved, but its list of services was not. Reopen it and choose the services again.",
          );
        }
      }
      toast.success(f.id ? "Booking updated" : "Booking created");
      await qc.invalidateQueries();
      onOpenChange(false);
    } catch (error) {
      toast.error(bookingError(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!f.id) return;
    if (!confirm("Delete this booking?")) return;
    const { error } = await supabase.from("bookings").delete().eq("id", f.id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    await qc.invalidateQueries();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="booking-sheet max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {f.id ? "Edit booking" : "New booking"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {!canUseSolo && !f.id && entitlement && (
            <div
              role={freeBookingLimitReached ? "alert" : undefined}
              className={
                freeBookingLimitReached
                  ? "rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
                  : "rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground"
              }
            >
              {freeBookingLimitReached
                ? `You've used all ${entitlement.booking_limit ?? 5} new bookings included in the Free plan this calendar month.`
                : `Free plan: ${freeRemaining} of ${entitlement.booking_limit ?? 5} new bookings left this calendar month.`}{" "}
              <Link to="/pricing" className="font-medium text-primary underline">
                Upgrade to Solo
              </Link>{" "}
              for unlimited bookings.
            </div>
          )}
          {bookingSupport.isError && (
            <div role="alert" className="rounded-xl bg-muted p-3 text-sm">
              Appointment changes are temporarily unavailable. Your existing records are safe.{" "}
              <button className="underline" onClick={() => bookingSupport.refetch()}>
                Try again
              </button>
            </div>
          )}
          {servicesError && (
            <div role="alert" className="text-sm text-destructive">
              Services could not load.{" "}
              <button onClick={() => reloadServices()} className="underline">
                Try again
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Client name">
              <Input
                value={f.client_name}
                onChange={(e) => setF({ ...f, client_name: e.target.value })}
                required
              />
            </Field>
            <Field label="Phone">
              <Input
                value={f.client_phone}
                onChange={(e) => setF({ ...f, client_phone: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Email (optional)">
            <Input
              type="email"
              value={f.client_email}
              onChange={(e) => setF({ ...f, client_email: e.target.value })}
            />
          </Field>

          <Field label="Services">
            {servicesLoading ? (
              <p role="status" className="text-sm text-muted-foreground">
                Loading services…
              </p>
            ) : (
              <>
                {(!!services?.length || !!keptLines.length) && (
                  <div className="space-y-2 rounded-xl border p-3 text-sm">
                    {services
                      ?.filter((service) => service.active || picked.includes(service.id))
                      .map((service) => (
                        <label key={service.id} className="flex items-center gap-3">
                          <Checkbox
                            checked={picked.includes(service.id)}
                            onCheckedChange={() => toggleService(service.id)}
                          />
                          <span className="min-w-0 grow break-words">{service.name}</span>
                          <span className="shrink-0 text-muted-foreground">
                            {inr(linePrice(service.id) ?? service.price_inr)}
                          </span>
                        </label>
                      ))}
                    {keptLines.map((line) => (
                      <div key={line.id} className="flex justify-between gap-3">
                        <span className="min-w-0 break-words">
                          {line.service_name}{" "}
                          <span className="text-xs text-muted-foreground">
                            (no longer on your menu)
                          </span>
                        </span>
                        <span className="shrink-0 text-muted-foreground">
                          {inr(line.price_inr)}
                        </span>
                      </div>
                    ))}
                    <p className="text-xs text-muted-foreground">
                      Tick one or more. The amount and duration update to match, and you can still
                      adjust them below.
                    </p>
                  </div>
                )}
                {!picked.length && !keptLines.length && (
                  <div className={services?.length ? "mt-2" : undefined}>
                    <Select
                      value={f.service_name}
                      onValueChange={(v) => setF({ ...f, service_id: null, service_name: v })}
                    >
                      <SelectTrigger
                        aria-label={services?.length ? "Or a general service" : "Service"}
                      >
                        <SelectValue placeholder="Choose a service" />
                      </SelectTrigger>
                      <SelectContent>
                        {DEFAULT_SERVICES.map((n) => (
                          <SelectItem key={n} value={n}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {!!services?.length && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Or pick a general service that is not on your menu.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Date">
              <Input
                type="date"
                value={f.booking_date}
                onChange={(e) => setF({ ...f, booking_date: e.target.value })}
              />
            </Field>
            <Field label="Time">
              <Input
                type="time"
                value={f.booking_time}
                onChange={(e) => setF({ ...f, booking_time: e.target.value })}
              />
            </Field>
          </div>

          <Field label="Duration (minutes)">
            <Input
              type="number"
              min={15}
              max={1440}
              step={1}
              value={f.duration_minutes}
              onChange={(e) => setF({ ...f, duration_minutes: e.target.value })}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Times are in India (IST). The appointment must fit your working hours and cannot
              overlap another booking.
            </p>
          </Field>
          <Field label="Venue">
            <Input
              value={f.venue}
              onChange={(e) => setF({ ...f, venue: e.target.value })}
              placeholder="Hotel / home address"
            />
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Amount (₹)">
              <Input
                type="number"
                step="0.01"
                min={0}
                value={f.amount}
                onChange={(e) => setF({ ...f, amount: e.target.value })}
              />
            </Field>
            <Field label="Total paid so far (₹)">
              <Input
                type="number"
                step="0.01"
                min={0}
                disabled={!canUseSolo}
                value={f.advance_paid}
                onChange={(e) => setF({ ...f, advance_paid: e.target.value })}
              />
            </Field>
          </div>
          {canUseSolo ? (
            <p className="-mt-2 text-xs text-muted-foreground">
              50% advance is {inr(advanceSplit(f.amount).advance)} · Balance still to collect{" "}
              {inr(Math.max(0, Number(f.amount) - Number(f.advance_paid)) || 0)}
            </p>
          ) : (
            <p className="-mt-2 text-xs text-muted-foreground">
              Advance and balance tracking is a Solo feature.{" "}
              <Link to="/pricing" className="text-primary underline">
                Upgrade to Solo
              </Link>
            </p>
          )}

          <Field label="Status">
            <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v })}>
              <SelectTrigger data-booking-state={f.status} className="font-semibold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="confirmed">Confirmed</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field label="Notes">
            <Textarea
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
              rows={3}
            />
          </Field>

          <div className="flex justify-between gap-2 pt-2">
            {f.id ? (
              <Button
                variant="outline"
                onClick={remove}
                className="text-destructive hover:text-destructive"
              >
                Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                onClick={save}
                disabled={
                  saving ||
                  servicesLoading ||
                  !f.client_name ||
                  !bookingSupport.data ||
                  freeBookingLimitReached
                }
                className="bg-gradient-primary text-primary-foreground"
              >
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  const child = isValidElement<{ id?: string }>(children)
    ? cloneElement(children, { id })
    : children;
  return (
    <div>
      <Label htmlFor={isValidElement(children) ? id : undefined} className="mb-1.5 block text-xs">
        {label}
      </Label>
      {child}
    </div>
  );
}
