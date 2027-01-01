import { InstallButton } from "@/components/install-app";
import { PushSettings } from "@/components/push-settings";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { BillingSettingsCard } from "@/components/billing-settings-card";
import { useEntitlements } from "@/hooks/use-entitlements";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useProfile } from "@/hooks/use-profile";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — BookEase" },
      { name: "description", content: "Manage your studio profile and preferences." },
      { property: "og:title", content: "Settings — BookEase" },
      { property: "og:description", content: "Manage your studio profile and preferences." },
    ],
  }),
  component: SettingsPage,
});

const DAYS = [
  { k: "mon", l: "Mon" }, { k: "tue", l: "Tue" }, { k: "wed", l: "Wed" },
  { k: "thu", l: "Thu" }, { k: "fri", l: "Fri" }, { k: "sat", l: "Sat" }, { k: "sun", l: "Sun" },
];

function SettingsPage() {
  const { data } = useProfile();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [f, setF] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingReminders, setSavingReminders] = useState(false);
  const { data: entitlement } = useEntitlements();
  const canUseWhatsApp = entitlement ? entitlement.has_solo_access : true;
  const reminders = useQuery({
    queryKey: ["whatsapp-reminders-setting", data?.user?.id],
    enabled: !!data?.user?.id,
    queryFn: async () => {
      const { data: setting, error } = await supabase.from("whatsapp_reminder_settings")
        .select("enabled").eq("user_id", data!.user.id).maybeSingle();
      if (error) throw error;
      return setting?.enabled ?? false;
    },
  });

  const changeReminders = async (enabled: boolean) => {
    if (!canUseWhatsApp) return toast.error("WhatsApp reminders are available on Solo.");
    setSavingReminders(true);
    const { error } = await supabase.rpc("set_whatsapp_reminders", { p_enabled: enabled });
    setSavingReminders(false);
    if (error) return toast.error(error.message);
    await qc.invalidateQueries({ queryKey: ["whatsapp-reminders-setting", data?.user?.id] });
    toast.success(enabled ? "Reminder preference enabled" : "Reminder preference disabled");
  };

  useEffect(() => {
    if (data?.profile) {
      const p = data.profile;
      setF({
        business_name: p.business_name ?? "",
        owner_name: p.owner_name ?? "",
        city: p.city ?? "",
        phone: p.phone ?? "",
        instagram: p.instagram ?? "",
        address: p.address ?? "",
        upi_id: p.upi_id ?? "",
        bio: p.bio ?? "",
        working_start: (p.working_hours as any)?.start ?? "09:00",
        working_end: (p.working_hours as any)?.end ?? "20:00",
        available_days: p.available_days ?? [],
        profile_photo_url: p.profile_photo_url ?? "",
      });
    }
  }, [data]);

  if (!f) return <AppShell title="Settings"><div className="py-20 text-center text-muted-foreground">Loading…</div></AppShell>;

  const upload = async (file: File) => {
    if (!data?.user) return;
    setUploading(true);
    const path = `${data.user.id}/profile-${Date.now()}.${file.name.split(".").pop()}`;
    const { error } = await supabase.storage.from("bookease-media").upload(path, file);
    if (error) { toast.error(error.message); setUploading(false); return; }
    const { data: pub } = supabase.storage.from("bookease-media").getPublicUrl(path);
    setF({ ...f, profile_photo_url: pub.publicUrl });
    setUploading(false);
  };

  const save = async () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.working_start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(f.working_end) || f.working_start >= f.working_end) return toast.error("Closing time must be after opening time. Overnight hours are not supported.");
    setSaving(true);
    const { error } = await supabase.from("profiles").update({
      business_name: f.business_name, owner_name: f.owner_name, city: f.city, phone: f.phone,
      instagram: (f.instagram ?? "").replace(/^@/, ""), address: f.address || null, upi_id: f.upi_id || null,
      bio: f.bio || null,
      working_hours: { start: f.working_start, end: f.working_end },
      available_days: f.available_days, profile_photo_url: f.profile_photo_url || null,
    }).eq("id", data!.user.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Saved");
    qc.invalidateQueries();
  };

  const deleteAccount = async () => {
    if (!confirm("This will sign you out and remove your data. Continue?")) return;
    await supabase.from("profiles").delete().eq("id", data!.user.id);
    await supabase.auth.signOut();
    nav({ to: "/" });
  };

  return (
    <AppShell title="Settings">
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="studio-paper settings-section p-5 sm:p-7 xl:col-span-2">
          <h2 className="mb-2 border-b border-border pb-4 font-display text-2xl">Profile</h2>
          <div className="mt-4 flex items-center gap-4">
            <Avatar className="h-20 w-20"><AvatarImage src={f.profile_photo_url ?? undefined} /><AvatarFallback>{(f.owner_name || "A")[0]}</AvatarFallback></Avatar>
            <label className="cursor-pointer">
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
              <span className="inline-flex items-center gap-2 rounded-xl border border-input px-4 py-2 text-sm hover:bg-accent">
                <Upload className="h-4 w-4" /> {uploading ? "Uploading…" : "Change photo"}
              </span>
            </label>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <F label="Business name"><Input value={f.business_name} onChange={(e) => setF({ ...f, business_name: e.target.value })} /></F>
            <F label="Owner name"><Input value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })} /></F>
            <F label="City"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></F>
            <F label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></F>
            <F label="Instagram"><Input value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} /></F>
            <F label="UPI ID"><Input value={f.upi_id} onChange={(e) => setF({ ...f, upi_id: e.target.value })} /></F>
            <div className="sm:col-span-2"><F label="Address"><Textarea rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></F></div>
            <div className="sm:col-span-2"><F label="Short bio (for public page)"><Textarea rows={3} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></F></div>
          </div>
        </Card>

        <Card className="studio-paper settings-section p-5 sm:p-7">
          <h2 className="mb-2 border-b border-border pb-4 font-display text-2xl">Availability</h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <F label="From"><Input type="time" value={f.working_start} onChange={(e) => setF({ ...f, working_start: e.target.value })} /></F>
            <F label="Till"><Input type="time" value={f.working_end} onChange={(e) => setF({ ...f, working_end: e.target.value })} /></F>
          </div>
          <div className="mt-4">
            <Label className="mb-2 block">Days</Label>
            <div className="flex flex-wrap gap-2">
              {DAYS.map(d => {
                const active = f.available_days.includes(d.k);
                return (
                  <button key={d.k} type="button"
                    onClick={() => setF({ ...f, available_days: active ? f.available_days.filter((x: string) => x !== d.k) : [...f.available_days, d.k] })}
                    className={`rounded-xl border px-3 py-2 text-sm ${active ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-accent"}`}>
                    {d.l}
                  </button>
                );
              })}
            </div>
          </div>
        </Card>
      </div>

      <InstallButton />
      <PushSettings />
      <BillingSettingsCard />

      <Card className="studio-paper settings-section mt-6 p-5 sm:p-7">
        <h2 className="font-display text-2xl">WhatsApp appointment reminders</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Customers must opt in when booking. Eligible confirmed appointments receive reminders 24 hours and 2 hours before the start time once WhatsApp sending is available.
        </p>
        {!canUseWhatsApp && (
          <p className="mt-3 rounded-xl border border-border bg-muted/50 p-3 text-sm">
            WhatsApp reminders are part of Solo.{" "}
            <Link to="/pricing" className="font-medium text-primary underline">
              Upgrade to Solo
            </Link>{" "}
            to enable them.
          </p>
        )}
        <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-border p-3.5 text-sm transition-colors hover:border-primary/40">
          <input
            type="checkbox"
            checked={reminders.data ?? false}
            disabled={!canUseWhatsApp || reminders.isPending || reminders.isError || savingReminders}
            onChange={(e) => changeReminders(e.target.checked)}
            className="h-5 w-5 shrink-0 cursor-pointer rounded accent-primary disabled:cursor-not-allowed"
          />
          Enable reminders for my bookings
        </label>
        {reminders.isError && <p role="alert" className="mt-2 text-sm text-destructive">Could not load reminder preference.</p>}
      </Card>

      <div className="mt-6 flex justify-between">
        <Button variant="outline" className="text-destructive" onClick={deleteAccount}>Delete account</Button>
        <Button onClick={save} disabled={saving} className="bg-gradient-primary text-primary-foreground">{saving ? "Saving…" : "Save changes"}</Button>
      </div>
    </AppShell>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><Label className="mb-1.5 block">{label}</Label>{children}</div>;
}
