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
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEffect, useState } from "react";
import { Plus, Upload, Clock } from "lucide-react";
import { toast } from "sonner";
import { inr } from "@/lib/format";
import { currentUserId } from "@/lib/current-user";
import { serviceFields } from "@/lib/booking-rules";
import { QueryFeedback } from "@/components/query-feedback";
import { useProfile } from "@/hooks/use-profile";

export const Route = createFileRoute("/_authenticated/services")({
  head: () => ({
    meta: [
      { title: "Services — BookEase" },
      { name: "description", content: "Your menu of services and prices." },
      { property: "og:title", content: "Services — BookEase" },
      { property: "og:description", content: "Your menu of services and prices." },
    ],
  }),
  component: ServicesPage,
});

function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}

function ServicesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Tables<"services"> | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["services"],
    queryFn: async () => {
      const userId = await currentUserId();
      const { data, error } = await supabase
        .from("services")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const toggle = async (s: Tables<"services">) => {
    const { error } = await supabase
      .from("services")
      .update({ active: !s.active })
      .eq("id", s.id)
      .select("id")
      .single();
    if (error) return toast.error("Could not change service visibility. Try again.");
    qc.invalidateQueries({ queryKey: ["services"] });
  };

  return (
    <AppShell title="Services">
      <QueryFeedback loading={isLoading} error={isError} retry={() => refetch()} />
      <div className="mb-6 flex justify-end">
        <Button
          onClick={() => {
            setEdit(null);
            setOpen(true);
          }}
          className="bg-gradient-primary text-primary-foreground"
        >
          <Plus className="mr-1.5 h-4 w-4" /> Add service
        </Button>
      </div>

      {!isLoading &&
        !isError &&
        (data?.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((s: Tables<"services">) => (
              <Card key={s.id} className="studio-paper service-entry overflow-hidden">
                {s.image_url ? (
                  <img src={s.image_url} alt={s.name} className="h-40 w-full object-cover" />
                ) : (
                  <div className="service-cover studio-wine" aria-hidden="true"><span>{s.name.slice(0,1)}</span></div>
                )}
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display text-2xl">{s.name}</div>
                      <div className="text-sm text-muted-foreground">
                        {inr(s.price_inr)} · <Clock className="inline h-3 w-3" />{" "}
                        {formatDuration(s.duration_minutes)}
                      </div>
                    </div>
                    <Switch
                      aria-label={`Show ${s.name} on booking page`}
                      checked={s.active}
                      onCheckedChange={() => toggle(s)}
                    />
                  </div>
                  {s.description && (
                    <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                      {s.description}
                    </p>
                  )}
                  <Button
                    variant="ghost"
                    className="mt-4 w-full bg-muted/60"
                    onClick={() => {
                      setEdit(s);
                      setOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="rounded-2xl p-16 text-center text-muted-foreground">
            No services yet. Add your first offering.
          </Card>
        ))}
      <ServiceDialog open={open} onOpenChange={setOpen} service={edit} />
    </AppShell>
  );
}

function ServiceDialog({
  open,
  onOpenChange,
  service,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  service?: Tables<"services"> | null;
}) {
  const qc = useQueryClient();
  const { data: prof } = useProfile();
  const [f, setF] = useState({
    name: "",
    price_inr: "5000",
    duration_minutes: "60",
    description: "",
    image_url: "",
    active: true,
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (service)
      setF({
        name: service.name,
        price_inr: String(service.price_inr),
        duration_minutes: String(service.duration_minutes),
        description: service.description ?? "",
        image_url: service.image_url ?? "",
        active: service.active,
      });
    else if (open)
      setF({
        name: "",
        price_inr: "5000",
        duration_minutes: "60",
        description: "",
        image_url: "",
        active: true,
      });
  }, [service, open]);

  const upload = async (file: File) => {
    if (!prof?.user) return;
    setUploading(true);
    const path = `${prof.user.id}/service-${Date.now()}.${file.name.split(".").pop()}`;
    const { error } = await supabase.storage
      .from("bookease-media")
      .upload(path, file);
    if (error) {
      toast.error(error.message);
      setUploading(false);
      return;
    }
    const { data: pub } = supabase.storage.from("bookease-media").getPublicUrl(path);
    setF((p) => ({ ...p, image_url: pub.publicUrl }));
    setUploading(false);
  };

  const save = async () => {
    if (!prof?.user) return toast.error("Your session has expired. Sign in again.");
    const parsed = serviceFields.safeParse(f);
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setSaving(true);
    const payload = {
      user_id: prof.user.id,
      ...parsed.data,
      description: f.description || null,
      image_url: f.image_url || null,
      active: f.active,
    };
    const q = service
      ? supabase.from("services").update(payload).eq("id", service.id)
      : supabase.from("services").insert(payload);
    const { error } = await q;
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(service ? "Updated" : "Service added");
    qc.invalidateQueries();
    onOpenChange(false);
  };

  const remove = async () => {
    if (!service || !confirm("Delete this service?")) return;
    const { error } = await supabase.from("services").delete().eq("id", service.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {service ? "Edit service" : "New service"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="service-name" className="mb-1.5 block">
              Name
            </Label>
            <Input
              id="service-name"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Bridal Makeup"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="service-price" className="mb-1.5 block">
                Price (₹)
              </Label>
              <Input
                id="service-price"
                type="number"
                min={0}
                value={f.price_inr}
                onChange={(e) => setF({ ...f, price_inr: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="service-duration" className="mb-1.5 block">
                Duration (mins)
              </Label>
              <Input
                id="service-duration"
                type="number"
                min={15}
                value={f.duration_minutes}
                onChange={(e) => setF({ ...f, duration_minutes: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="service-description" className="mb-1.5 block">
              Description
            </Label>
            <Textarea
              id="service-description"
              rows={3}
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
          </div>
          <div>
            <Label>Image</Label>
            {f.image_url && (
              <img src={f.image_url} alt="" className="mb-2 h-32 w-full rounded-xl object-cover" />
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-input px-4 py-2 text-sm hover:bg-accent">
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              />
              <Upload className="h-4 w-4" /> {uploading ? "Uploading…" : "Upload image"}
            </label>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border p-3">
            <Label>Active (visible on booking page)</Label>
            <Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} />
          </div>
          <div className="flex items-center justify-between pt-2">
            {service ? (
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
                disabled={saving || uploading || !f.name.trim()}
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
