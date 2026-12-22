import type { Tables } from "@/integrations/supabase/types";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BookingDialog } from "@/components/booking-dialog";
import { localDateKey } from "@/lib/booking-rules";
import { QueryFeedback } from "@/components/query-feedback";
import { formatTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/calendar")({
  head: () => ({
    meta: [
      { title: "Calendar — BookEase" },
      { name: "description", content: "Month view of every booking." },
      { property: "og:title", content: "Calendar — BookEase" },
      { property: "og:description", content: "Month view of every booking." },
    ],
  }),
  component: CalendarPage,
});

function CalendarPage() {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });
  const [selected, setSelected] = useState<Tables<"bookings"> | null>(null);
  const [open, setOpen] = useState(false);

  const monthStart = useMemo(() => new Date(cursor), [cursor]);
  const monthEnd = useMemo(
    () => new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0),
    [cursor],
  );
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["calendar", localDateKey(monthStart).slice(0, 7)],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("*")
        .gte("booking_date", localDateKey(monthStart))
        .lte("booking_date", localDateKey(monthEnd))
        .order("booking_time");
      if (error) throw error;
      return data ?? [];
    },
  });

  const cells = useMemo(() => {
    const firstDay = monthStart.getDay();
    const daysInMonth = monthEnd.getDate();
    const arr: (Date | null)[] = [];
    for (let i = 0; i < firstDay; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++)
      arr.push(new Date(cursor.getFullYear(), cursor.getMonth(), d));
    while (arr.length % 7) arr.push(null);
    return arr;
  }, [cursor, monthStart, monthEnd]);

  const byDate: Record<string, Tables<"bookings">[]> = {};
  (data ?? []).forEach((b) => {
    (byDate[b.booking_date] ??= []).push(b);
  });

  return (
    <AppShell title="Calendar">
      <QueryFeedback loading={isLoading} error={isError} retry={() => refetch()} />
      <Card className="studio-paper month-view overflow-hidden">
        <div className="flex items-center justify-between studio-wine p-5">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous month"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="font-display text-3xl">
            {cursor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next month"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="grid grid-cols-7 border-b border-border text-center text-xs font-medium text-primary">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 min-w-0">
          {cells.map((d, i) => {
            const iso = d ? localDateKey(d) : null;
            const list = (iso && byDate[iso]) || [];
            const isToday = iso === localDateKey();
            return (
              <div
                key={i}
                className={`min-w-0 min-h-24 border-b border-r border-border p-1.5 sm:min-h-32 ${!d ? "bg-muted/30" : ""} ${(i + 1) % 7 === 0 ? "border-r-0" : ""}`}
              >
                {d && (
                  <>
                    <div
                      className={`mb-1 text-xs ${isToday ? "grid h-7 w-7 place-items-center rounded-xl bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                    >
                      {d.getDate()}
                    </div>
                    <div className="space-y-1">
                      {list.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => {
                            setSelected(b);
                            setOpen(true);
                          }}
                          className={`block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[10px] sm:text-xs font-medium sm:py-1 ${statusColor(b.status)}`}
                        >
                          {formatTime(b.booking_time)} {b.client_name}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="mt-4 flex flex-wrap gap-3 text-xs">
        <Legend color="bg-warning/40" label="Pending" />
        <Legend color="bg-primary/30" label="Confirmed" />
        <Legend color="bg-success/40" label="Completed" />
        <Legend color="bg-muted" label="Cancelled" />
      </div>

      <BookingDialog open={open} onOpenChange={setOpen} booking={selected} />
    </AppShell>
  );
}

function statusColor(s: string) {
  return (
    {
      pending: "bg-warning/30 text-foreground",
      confirmed: "bg-primary/20 text-primary",
      completed: "bg-success/30 text-foreground",
      cancelled: "bg-muted text-muted-foreground line-through",
    }[s] ?? "bg-muted"
  );
}
function Legend({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`h-3 w-3 rounded ${color}`} />
      {label}
    </div>
  );
}
