import { Portrait, portraitIndex } from "@/components/studio-portrait";
import type { Tables } from "@/integrations/supabase/types";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState } from "react";
import { BookingDialog } from "@/components/booking-dialog";
import { advanceSplit, advanceStatus, bookingBalance, normalizePhone } from "@/lib/booking-rules";
import { QueryFeedback } from "@/components/query-feedback";
import { StatusBadge } from "./dashboard";
import { formatDate, formatTime, inr } from "@/lib/format";
import { Plus, Search, MessageCircle, Phone, Lock } from "lucide-react";
import { bookingMessageLabels, type BookingMessageKind } from "@/lib/booking-messages";
import { waLink, waConfirmation, waReminder, waPaymentReminder, waThankYou } from "@/lib/whatsapp";
import { useProfile } from "@/hooks/use-profile";
import { useEntitlements } from "@/hooks/use-entitlements";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/_authenticated/bookings")({
  head: () => ({
    meta: [
      { title: "Bookings — BookEase" },
      { name: "description", content: "All your bookings in one place." },
      { property: "og:title", content: "Bookings — BookEase" },
      { property: "og:description", content: "All your bookings in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BookingsPage,
});

function BookingsPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Tables<"bookings"> | null>(null);
  const { data: prof } = useProfile();
  const { data: entitlement } = useEntitlements();
  const canUseSolo = entitlement ? entitlement.has_solo_access : true;
  const {
    data: bookings,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["bookings", status],
    queryFn: async () => {
      let q = supabase
        .from("bookings")
        .select("*, booking_services(service_name, price_inr, position)")
        .order("booking_date", { ascending: false });
      if (status !== "all") q = q.eq("status", status as Tables<"bookings">["status"]);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const filtered = (bookings ?? []).filter(
    (b) =>
      !q ||
      [b.client_name, b.service_name, b.venue, b.client_phone]
        .filter(Boolean)
        .some((v) => v?.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <AppShell title="Bookings">
      <QueryFeedback loading={isLoading} error={isError} retry={() => refetch()} />
      <div className="studio-filters mb-6 flex flex-wrap gap-3">
        <div className="relative min-w-0 basis-56 grow">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search client, service, venue…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="confirmed">Confirmed</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Button
          onClick={() => {
            setEdit(null);
            setOpen(true);
          }}
          className="bg-gradient-primary text-primary-foreground"
        >
          <Plus className="mr-1.5 h-4 w-4" /> New booking
        </Button>
      </div>

      {!isLoading && !isError && (
        <Card className="booking-list studio-paper">
          {filtered.length ? (
            <ul className="divide-y divide-border">
              {filtered.map((b) => {
                const phone = normalizePhone(b.client_phone ?? "");
                const hasPhone = /^[6-9]\d{9}$/.test(phone);
                const messages = {
                  confirm: waConfirmation,
                  reminder: waReminder,
                  payment: waPaymentReminder,
                  thanks: waThankYou,
                };
                return (
                  <li key={b.id} className="booking-row">
                    <button
                      className="booking-contact"
                      onClick={() => {
                        setEdit(b);
                        setOpen(true);
                      }}
                    >
                      <Portrait i={portraitIndex(b.client_name)} />
                      <span className="font-semibold">{b.client_name}</span>
                      <div className="text-sm text-muted-foreground">
                        {b.service_name} · {formatDate(b.booking_date)}
                        {b.booking_time ? " · " + formatTime(b.booking_time) : ""}
                        {b.booking_services.length > 1 && (
                          <div className="mt-1 text-xs">
                            {[...b.booking_services]
                              .sort((x, y) => x.position - y.position)
                              .map((item) => `${item.service_name} ${inr(item.price_inr)}`)
                              .join(" · ")}
                          </div>
                        )}
                      </div>
                    </button>
                    <div className="text-sm sm:text-right">
                      <div>Total {inr(b.amount)}</div>
                      <div className="text-xs text-muted-foreground">
                        {advanceStatus(b)}
                        {advanceStatus(b) === "Advance not paid" ||
                        advanceStatus(b) === "Advance part paid"
                          ? ` · 50% is ${inr(advanceSplit(b.amount).advance)}`
                          : ` · ${inr(b.advance_paid)}`}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Balance {inr(bookingBalance(b))}
                      </div>
                    </div>
                    <StatusBadge status={b.status} />
                    <div className="flex flex-wrap items-center gap-2">
                      {hasPhone ? (
                        <Button variant="outline" size="sm" asChild>
                          <a href={`tel:+91${phone}`} aria-label={`Call ${b.client_name}`}>
                            <Phone className="h-4 w-4" /> Call
                          </a>
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled
                          aria-label={`Call ${b.client_name}`}
                        >
                          <Phone className="h-4 w-4" /> Call
                        </Button>
                      )}
                      {canUseSolo ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!hasPhone || !prof?.profile}
                              aria-label={`WhatsApp ${b.client_name}`}
                            >
                              <MessageCircle className="h-4 w-4" /> WhatsApp
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <div className="px-2 py-1.5 text-xs font-medium text-primary">
                              Send via BookEase WhatsApp
                            </div>
                            {(Object.keys(bookingMessageLabels) as BookingMessageKind[]).map(
                              (kind) => {
                                const balance = bookingBalance(b);
                                const eligible =
                                  b.status !== "cancelled" &&
                                  (kind === "confirm" || kind === "reminder"
                                    ? b.status === "confirmed"
                                    : kind === "thanks"
                                      ? b.status === "completed"
                                      : (b.status === "confirmed" || b.status === "completed") &&
                                        balance > 0);
                                const hint = !eligible
                                  ? b.status === "cancelled"
                                    ? "Unavailable for cancelled bookings"
                                    : kind === "thanks"
                                      ? "Mark booking completed first"
                                      : kind === "payment"
                                        ? balance <= 0
                                          ? "No pending balance"
                                          : "Confirm booking first"
                                        : "Confirm booking first"
                                  : undefined;
                                return (
                                  <DropdownMenuItem
                                    key={`auto-${kind}`}
                                    disabled={!eligible}
                                    title={hint}
                                    onSelect={async () => {
                                      const { error } = await (supabase.rpc as unknown as (
                                        fn: string,
                                        args: Record<string, unknown>,
                                      ) => Promise<{ error: { message: string } | null }>)(
                                        "queue_manual_whatsapp_message",
                                        { p_booking_id: b.id, p_kind: kind },
                                      );
                                      if (error) return toast.error(error.message);
                                      toast.success(
                                        `${bookingMessageLabels[kind]} queued — sends within a minute.`,
                                      );
                                    }}
                                  >
                                    <span className="flex w-full items-center justify-between gap-3">
                                      <span>{bookingMessageLabels[kind]}</span>
                                      {!eligible && (
                                        <span className="text-[10px] text-muted-foreground">
                                          {kind === "payment" && balance <= 0
                                            ? "Paid"
                                            : b.status === "cancelled"
                                              ? "Cancelled"
                                              : kind === "thanks"
                                                ? "Complete first"
                                                : "Confirm first"}
                                        </span>
                                      )}
                                    </span>
                                  </DropdownMenuItem>
                                );
                              },
                            )}
                            <DropdownMenuSeparator />
                            <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                              Open in WhatsApp
                            </div>
                            {(Object.keys(bookingMessageLabels) as BookingMessageKind[]).map(
                              (kind) => (
                                <DropdownMenuItem key={kind} asChild>
                                  <a
                                    href={waLink(phone, messages[kind](b, prof?.profile ?? {}))}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    {bookingMessageLabels[kind]}
                                  </a>
                                </DropdownMenuItem>
                              ),
                            )}
                            <div className="max-w-64 px-2 py-2 text-[11px] leading-relaxed text-muted-foreground">
                              BookEase sends automatically via your approved templates; Open in
                              WhatsApp lets you send directly from your phone.
                            </div>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          asChild
                          title="WhatsApp messages are available on Solo"
                        >
                          <Link to="/pricing" aria-label={`WhatsApp ${b.client_name} — Solo feature`}>
                            <Lock className="h-4 w-4" /> WhatsApp
                          </Link>
                        </Button>
                      )}
                      {!hasPhone && (
                        <p className="w-full text-xs text-muted-foreground">
                          Edit booking to add a valid mobile number.
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="py-16 text-center text-muted-foreground">
              {q || status !== "all"
                ? "No bookings match your search or filters."
                : "No bookings yet. Create your first one."}
            </div>
          )}
        </Card>
      )}

      <BookingDialog open={open} onOpenChange={setOpen} booking={edit} />
    </AppShell>
  );
}

