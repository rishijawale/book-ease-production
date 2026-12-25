import { Portrait, portraitIndex } from "@/components/studio-portrait";
import type { Tables } from "@/integrations/supabase/types";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Search, Star, Phone, Mail } from "lucide-react";
import { toast } from "sonner";
import { QueryFeedback } from "@/components/query-feedback";
import { clientFields, localDateKey } from "@/lib/booking-rules";
import { inr } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/clients")({
  head: () => ({
    meta: [
      { title: "Clients — BookEase" },
      { name: "description", content: "Your client book." },
      { property: "og:title", content: "Clients — BookEase" },
      { property: "og:description", content: "Your client book." },
    ],
  }),
  component: ClientsPage,
});

function ClientsPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [openNew, setOpenNew] = useState(false);
  const [detail, setDetail] = useState<Tables<"clients"> | null>(null);

  const {
    data: clients,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["clients"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("*")
        .order("is_favorite", { ascending: false })
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = useQuery({
    queryKey: ["clients-stats"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("client_id, amount, status, booking_date");
      if (error) throw error;
      return data ?? [];
    },
  });

  const enriched = (clients ?? []).map((c: Tables<"clients">) => {
    const bs = (stats ?? []).filter((b) => b.client_id === c.id);
    return {
      ...c,
      bookings_count: bs.length,
      total_revenue: bs
        .filter((b) => b.status === "completed")
        .reduce((s: number, b) => s + Number(b.amount), 0),
      upcoming: bs.filter(
        (b) => b.booking_date >= localDateKey() && ["pending", "confirmed"].includes(b.status),
      ).length,
    };
  });
  const filtered = enriched.filter(
    (c) =>
      !q ||
      [c.name, c.phone, c.email]
        .filter(Boolean)
        .some((v) => v?.toLowerCase().includes(q.toLowerCase())),
  );

  const toggleFav = async (c: Tables<"clients">) => {
    const { error } = await supabase
      .from("clients")
      .update({ is_favorite: !c.is_favorite })
      .eq("id", c.id)
      .select("id")
      .single();
    if (error) return toast.error("Could not update this client. Try again.");
    qc.invalidateQueries({ queryKey: ["clients"] });
  };

  return (
    <AppShell title="Clients">
      <QueryFeedback
        loading={isLoading || statsLoading}
        error={isError || statsError}
        retry={() => {
          refetch();
          refetchStats();
        }}
      />
      <div className="studio-filters mb-6 flex flex-wrap gap-3">
        <div className="relative min-w-0 basis-56 grow">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search name, phone, email…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button
          onClick={() => setOpenNew(true)}
          className="bg-gradient-primary text-primary-foreground"
        >
          <Plus className="mr-1.5 h-4 w-4" /> Add client
        </Button>
      </div>

      {!isLoading &&
        !statsLoading &&
        !isError &&
        !statsError &&
        (filtered.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((c) => (
              <Card
                key={c.id}
                className="studio-paper client-entry p-5"
              >
                <div className="flex items-start gap-3">
                  <Portrait i={portraitIndex(c.name)}/>
                  <button className="min-w-0 flex-1 text-left" onClick={() => setDetail(c)}>
                    <div className="flex items-center gap-1.5">
                      <div className="truncate font-display text-xl">{c.name}</div>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      {c.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 shrink-0" />
                          {c.phone}
                        </span>
                      )}
                      {c.email && (
                        <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                          <Mail className="h-3 w-3 shrink-0" />
                          <span className="truncate">{c.email}</span>
                        </span>
                      )}
                    </div>
                  </button>
                  <button
                    aria-label={c.is_favorite ? "Remove from favorites" : "Add to favorites"}
                    onClick={() => toggleFav(c)}
                    className="text-muted-foreground hover:text-gold"
                  >
                    <Star className={`h-4 w-4 ${c.is_favorite ? "fill-gold text-gold" : ""}`} />
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <Stat n={c.bookings_count} l="Bookings" />
                  <Stat n={inr(c.total_revenue)} l="Revenue" />
                  <Stat n={c.upcoming} l="Upcoming" />
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="rounded-2xl p-16 text-center text-muted-foreground">
            {q
              ? "No clients match your search."
              : "No clients yet. Add one, or create a booking with a phone number."}
          </Card>
        ))}

      <ClientDialog open={openNew} onOpenChange={setOpenNew} />
      <ClientDialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)} client={detail} />
    </AppShell>
  );
}

function Stat({ n, l }: { n: string | number; l: string }) {
  return (
    <div className="client-stat py-2">
      <div className="text-sm font-medium">{n}</div>
      <div className="text-[10px] font-medium text-muted-foreground">{l}</div>
    </div>
  );
}

export function ClientDialog({
  open,
  onOpenChange,
  client,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  client?: Tables<"clients"> | null;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: "", phone: "", email: "", notes: "", is_favorite: false });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open)
      setF({
        name: client?.name ?? "",
        phone: client?.phone ?? "",
        email: client?.email ?? "",
        notes: client?.notes ?? "",
        is_favorite: !!client?.is_favorite,
      });
  }, [client, open]);

  const save = async () => {
    const parsed = clientFields.safeParse(f);
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setSaving(true);
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) {
      setSaving(false);
      return toast.error("Your session has expired. Sign in again.");
    }
    const payload = {
      user_id: userRes.user.id,
      ...f,
      ...parsed.data,
      email: parsed.data.email || null,
      phone: parsed.data.phone || null,
      notes: f.notes || null,
    };
    const q = client
      ? supabase.from("clients").update(payload).eq("id", client.id)
      : supabase.from("clients").insert(payload);
    const { error } = await q;
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(client ? "Updated" : "Client added");
    qc.invalidateQueries();
    onOpenChange(false);
    setF({ name: "", phone: "", email: "", notes: "", is_favorite: false });
  };

  const remove = async () => {
    if (!client || !confirm("Delete this client?")) return;
    const { error } = await supabase.from("clients").delete().eq("id", client.id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    qc.invalidateQueries();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setF({ name: "", phone: "", email: "", notes: "", is_favorite: false });
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {client ? "Edit client" : "New client"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="client-name" className="mb-1.5 block">
              Name
            </Label>
            <Input
              id="client-name"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="client-phone" className="mb-1.5 block">
              Phone
            </Label>
            <Input
              id="client-phone"
              value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="client-email" className="mb-1.5 block">
              Email
            </Label>
            <Input
              id="client-email"
              type="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="client-notes" className="mb-1.5 block">
              Notes
            </Label>
            <Textarea
              id="client-notes"
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
              rows={3}
            />
          </div>
          <div className="flex items-center justify-between pt-2">
            {client ? (
              <Button variant="outline" onClick={remove} className="text-destructive">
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
                disabled={saving || !f.name}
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
