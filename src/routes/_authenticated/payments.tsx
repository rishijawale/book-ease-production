import { PaymentDialog } from "@/components/payment-dialog";
import { useState } from "react";
import { currentUserId } from "@/lib/current-user";
import type { Tables } from "@/integrations/supabase/types";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useEntitlements } from "@/hooks/use-entitlements";
import { inr, formatDate } from "@/lib/format";
import { Download, TrendingUp, Wallet, Clock, Lock, Sparkles } from "lucide-react";
import { bookingBalance, bookingTotals, localDateKey } from "@/lib/booking-rules";
import { QueryFeedback } from "@/components/query-feedback";
import { StatusBadge } from "./dashboard";

export const Route = createFileRoute("/_authenticated/payments")({
  head: () => ({
    meta: [
      { title: "Payments — BookEase" },
      { name: "description", content: "Track advances, balances and revenue." },
      { property: "og:title", content: "Payments — BookEase" },
      { property: "og:description", content: "Track advances, balances and revenue." },
    ],
  }),
  component: PaymentsPage,
});

function PaymentsPage() {
  const [payment, setPayment] = useState<Tables<"bookings"> | null>(null);
  const { data: entitlement } = useEntitlements();
  const canUseSolo = entitlement ? entitlement.has_solo_access : true;
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["payments-bookings"],
    queryFn: async () => {
      const user = await currentUserId();
      const rows: Tables<"bookings">[] = [];
      for (;;) {
        const { data, error, count } = await supabase
          .from("bookings")
          .select("*", { count: "exact" })
          .eq("user_id", user)
          .order("booking_date", { ascending: false })
          .order("id")
          .range(rows.length, rows.length + 499);
        if (error) throw error;
        rows.push(...data);
        if (!data.length || count === null || rows.length >= count) return rows;
      }
    },
  });

  const totals = bookingTotals(data ?? []);

  const exportCsv = () => {
    if (!canUseSolo) return;
    const rows = [
      ["Date", "Client", "Service", "Amount", "Paid", "Balance", "Status"],
      ...(data ?? []).map((b: Tables<"bookings">) => [
        b.booking_date,
        b.client_name,
        b.service_name,
        b.amount,
        b.advance_paid,
        bookingBalance(b).toFixed(2),
        b.status,
      ]),
    ];
    const csv = rows
      .map((r) =>
        r
          .map(
            (c) =>
              `"${String(c ?? "")
                .replace(/^[=+@\-\t\r]/, "'$&")
                .replace(/"/g, '""')}"`,
          )
          .join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `bookease-payments-${localDateKey()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell title="Payments">
      {payment && <PaymentDialog booking={payment} close={() => setPayment(null)} />}
      <QueryFeedback loading={isLoading} error={isError} retry={() => refetch()} />
      {!canUseSolo && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-soft">
          <p>
            <span className="font-semibold">Advance tracking and CSV export are part of Solo.</span>{" "}
            <span className="text-muted-foreground">
              Upgrade to record payments, track balances and export your bookings.
            </span>
          </p>
          <Link
            to="/pricing"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground"
          >
            <Sparkles className="h-3.5 w-3.5" /> Upgrade to Solo
          </Link>
        </div>
      )}
      <div className="mb-6 flex justify-end">
        {canUseSolo ? (
          <Button variant="outline" onClick={exportCsv} disabled={isLoading || isError}>
            <Download className="mr-1.5 h-4 w-4" /> Export CSV
          </Button>
        ) : (
          <Button variant="outline" asChild>
            <Link to="/pricing" title="CSV export is available on Solo">
              <Lock className="mr-1.5 h-4 w-4" /> Export CSV · Solo
            </Link>
          </Button>
        )}
      </div>

      <div className="payment-tiles grid gap-4 sm:grid-cols-3">
        <Tile
          label="Revenue (completed)"
          value={inr(totals.revenue)}
          icon={TrendingUp}
          tone="success"
        />
        <Tile label="Total received" value={inr(totals.advance)} icon={Wallet} tone="primary" />
        <Tile label="Pending balance" value={inr(totals.pending)} icon={Clock} tone="warn" />
      </div>

      <Card className="balance-sheet studio-paper mt-6 overflow-hidden">
        <div className="border-b border-border p-5">
          <h2 className="font-display text-2xl">Booking balances</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Booking amounts and recorded payments. These are not verified payment transactions.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-sm text-muted-foreground">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Client</th>
                <th className="p-3">Service</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Balance</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((b: Tables<"bookings">) => (
                <tr key={b.id} className="border-t border-border">
                  <td className="p-3 text-muted-foreground">{formatDate(b.booking_date)}</td>
                  <td className="p-3 font-medium">
                    {b.client_name}
                    {bookingBalance(b) > 0 &&
                      (canUseSolo ? (
                        <button
                          type="button"
                          className="block mt-1 text-xs text-primary underline"
                          onClick={() => setPayment(b)}
                        >
                          Record payment
                        </button>
                      ) : (
                        <Link
                          to="/pricing"
                          className="mt-1 block text-xs text-primary underline"
                        >
                          Upgrade to record payments
                        </Link>
                      ))}
                  </td>
                  <td className="p-3">{b.service_name}</td>
                  <td className="p-3 text-right">{inr(b.amount)}</td>
                  <td className="p-3 text-right">{inr(b.advance_paid)}</td>
                  <td className="p-3 text-right">{inr(bookingBalance(b))}</td>
                  <td className="p-3">
                    <StatusBadge status={b.status} />
                  </td>
                </tr>
              ))}
              {!isLoading && !isError && (!data || data.length === 0) && (
                <tr>
                  <td colSpan={7} className="p-16 text-center text-muted-foreground">
                    No booking balances yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </AppShell>
  );
}

function Tile({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  icon: typeof Wallet;
  tone: string;
}) {
  const toneMap: Record<string, string> = {
    primary: "bg-gradient-primary text-primary-foreground",
    success: "bg-success text-success-foreground",
    warn: "bg-warning text-warning-foreground",
  };
  const toneClass = toneMap[tone as string];
  return (
    <Card className="studio-paper payment-tile p-5">
      <div className={`grid h-10 w-10 place-items-center rounded-xl ${toneClass}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="mt-4 text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-3xl lg:text-4xl">{value}</div>
    </Card>
  );
}
