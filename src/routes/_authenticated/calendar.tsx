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
  const [selectedDay, setSelectedDay] = useState<string>(() => localDateKey());
  const [open, setOpen] = useState(false);

  const monthStart = useMemo(() => new Date(cursor), [cursor]);
  const todayKey = localDateKey();
  const isCurrentMonth =
    cursor.getFullYear() === new Date().getFullYear() &&
    cursor.getMonth() === new Date().getMonth();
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
        <div className="flex flex-wrap items-center justify-between gap-3 studio-wine p-4 sm:p-5">
          <Button
            variant="ghost"
            size="icon"
            className="border border-white/25 text-white hover:bg-white/15 hover:text-white"
            aria-label="Previous month"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-3">
            <div className="font-display text-2xl text-white sm:text-3xl">
              {cursor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
            </div>
            {!isCurrentMonth && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 border border-white/25 px-3 text-xs text-white hover:bg-white/15 hover:text-white"
                onClick={() => {
                  const now = new Date();
                  now.setDate(1);
                  setCursor(now);
                  setSelectedDay(todayKey);
                }}
              >
                Today
              </Button>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="border border-white/25 text-white hover:bg-white/15 hover:text-white"
            aria-label="Next month"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="grid grid-cols-7 border-b border-border text-center text-xs font-medium text-primary">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="py-2">
              <span className="sm:hidden">{d.slice(0, 1)}</span>
              <span className="hidden sm:inline">{d}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 min-w-0">
          {cells.map((d, i) => {
            const iso = d ? localDateKey(d) : null;
            const list = (iso && byDate[iso]) || [];
            const isToday = iso === todayKey;
            const isSelectedDay = iso === selectedDay;
            return (
              <div
                key={i}
                onClick={() => {
                  if (iso) setSelectedDay(iso);
                }}
                className={`min-w-0 min-h-14 border-b border-r border-border p-1.5 sm:min-h-32 ${!d ? "bg-muted/30" : "cursor-pointer sm:cursor-default"} ${(i + 1) % 7 === 0 ? "border-r-0" : ""} ${isSelectedDay ? "bg-accent/50 sm:bg-transparent" : ""}`}
              >
                {d && (
                  <>
                    <div
                      className={`mb-1 text-xs ${isToday ? "grid h-6 w-6 place-items-center rounded-lg bg-primary text-primary-foreground sm:h-7 sm:w-7 sm:rounded-xl" : "text-muted-foreground"}`}
                    >
                      {d.getDate()}
                    </div>
                    {list.length > 0 && (
                      <div className="flex flex-wrap gap-1 sm:hidden" aria-hidden="true">
                        {list.slice(0, 3).map((b) => (
                          <span
                            key={b.id}
                            className={`h-1.5 w-1.5 rounded-full ${statusDot(b.status)}`}
                          />
                        ))}
                        {list.length > 3 && (
                          <span className="text-[9px] leading-none text-muted-foreground">
                            +{list.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="hidden space-y-1 sm:block">
                      {list.map((b) => (
                        <button
                          key={b.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(b);
                            setOpen(true);
                          }}
                          className={`block w-full truncate rounded-md px-1.5 py-1 text-left text-xs font-medium ${statusColor(b.status)}`}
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

      <Card className="studio-paper mt-4 p-4 sm:hidden">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg">
            {new Date(selectedDay + "T12:00:00").toLocaleDateString("en-IN", {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
          </h2>
          <span className="text-xs text-muted-foreground">
            {(byDate[selectedDay] ?? []).length}{" "}
            {(byDate[selectedDay] ?? []).length === 1 ? "booking" : "bookings"}
          </span>
        </div>
        {(byDate[selectedDay] ?? []).length ? (
          <div className="space-y-2">
            {(byDate[selectedDay] ?? []).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSelected(b);
                  setOpen(true);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${statusColor(b.status)}`}
              >
                <span className="min-w-0 truncate font-medium">
                  {b.client_name}
                  <span className="ml-2 text-xs font-normal opacity-80">{b.service_name}</span>
                </span>
                <span className="shrink-0 text-xs">{formatTime(b.booking_time)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No appointments on this day.</p>
        )}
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
function statusDot(s: string) {
  return (
    {
      pending: "bg-amber-500",
      confirmed: "bg-primary",
      completed: "bg-emerald-600",
      cancelled: "bg-muted-foreground/50",
    }[s] ?? "bg-muted-foreground"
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
