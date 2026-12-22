import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";
import { slugify } from "@/lib/format";
import { useProfile } from "@/hooks/use-profile";
import { useQueryClient } from "@tanstack/react-query";
import { Flower2, Upload } from "lucide-react";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({
    meta: [
      { title: "Set up your studio — BookEase" },
      { name: "description", content: "Tell us about your business to get started." },
      { property: "og:title", content: "Set up your studio — BookEase" },
      { property: "og:description", content: "Tell us about your business to get started." },
    ],
  }),
  component: Onboarding,
});

const DAYS = [
  { k: "mon", l: "Mon" }, { k: "tue", l: "Tue" }, { k: "wed", l: "Wed" },
  { k: "thu", l: "Thu" }, { k: "fri", l: "Fri" }, { k: "sat", l: "Sat" }, { k: "sun", l: "Sun" },
];

function Onboarding() {
  const { data } = useProfile();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    business_name: "",
    owner_name: "",
    category: "makeup" as "makeup" | "mehendi" | "both",
    city: "",
    phone: "",
    instagram: "",
    address: "",
    upi_id: "",
    working_start: "09:00",
    working_end: "20:00",
    available_days: ["mon", "tue", "wed", "thu", "fri", "sat"] as string[],
    profile_photo_url: "" as string | null,
    slug: "",
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data?.profile) {
      const p = data.profile;
      setForm((f) => ({
        ...f,
        business_name: p.business_name ?? "",
        owner_name: p.owner_name ?? "",
        category: (p.category as any) ?? "makeup",
        city: p.city ?? "",
        phone: p.phone ?? "",
        instagram: p.instagram ?? "",
        address: p.address ?? "",
        upi_id: p.upi_id ?? "",
        working_start: (p.working_hours as any)?.start ?? "09:00",
        working_end: (p.working_hours as any)?.end ?? "20:00",
        available_days: p.available_days ?? f.available_days,
        profile_photo_url: p.profile_photo_url ?? "",
        slug: p.slug ?? "",
      }));
    }
  }, [data]);

  const uploadPhoto = async (file: File) => {
    if (!data?.user) return;
    setUploading(true);
    const ext = file.name.split(".").pop();
    const path = `${data.user.id}/profile-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("bookease-media").upload(path, file);
    if (error) {
      toast.error(error.message);
      setUploading(false);
      return;
    }
    const { data: pub } = supabase.storage.from("bookease-media").getPublicUrl(path);
    setForm((f) => ({ ...f, profile_photo_url: pub.publicUrl }));
    setUploading(false);
  };

  const save = async () => {
    if (!data?.user) return;
    setSaving(true);
    const desiredSlug = form.slug || slugify(form.business_name || form.owner_name || "artist");
    // ensure unique slug
    let finalSlug = desiredSlug;
    for (let i = 0; i < 5; i++) {
      const { data: exists, error: slugError } = await supabase.rpc("get_public_artist_profile", { p_slug: finalSlug }).maybeSingle();
      if (slugError) { setSaving(false); toast.error("Could not check your booking link. Please try again."); return; }
      if (!exists || exists.id === data.user.id) break;
      finalSlug = `${desiredSlug}-${Math.floor(Math.random() * 1000)}`;
    }
    const { error } = await supabase
      .from("profiles")
      .update({
        business_name: form.business_name,
        owner_name: form.owner_name,
        category: form.category,
        city: form.city,
        phone: form.phone,
        instagram: form.instagram.replace(/^@/, ""),
        address: form.address || null,
        upi_id: form.upi_id || null,
        working_hours: { start: form.working_start, end: form.working_end },
        available_days: form.available_days,
        profile_photo_url: form.profile_photo_url || null,
        slug: finalSlug,
        onboarded: true,
      })
      .eq("id", data.user.id)
      .select("id")
      .single();
    setSaving(false);
    if (error) return toast.error(error.message);
    await qc.invalidateQueries();
    toast.success("You're all set!");
    nav({ to: "/dashboard" });
  };

  return (
    <div className="bridal-backdrop studio-public min-h-screen bg-gradient-hero px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-primary text-primary-foreground shadow-elegant">
            <Flower2 className="h-4 w-4" />
          </div>
          <span className="font-display text-2xl">BookEase</span>
        </div>
        <div className="studio-paper rounded-3xl border border-border bg-card p-6 shadow-elegant sm:p-10">
          <div aria-hidden="true" className="mb-5 flex gap-2">{[1,2,3].map(n => <span key={n} className={n <= step ? "h-1 flex-1 rounded-full bg-primary" : "h-1 flex-1 rounded-full bg-muted"} />)}</div>
          <div className="mb-2 text-xs text-muted-foreground">Step {step} of 3</div>
          <h1 className="font-display text-3xl">
            {step === 1 && "Tell us about your studio"}
            {step === 2 && "How can clients reach you?"}
            {step === 3 && "Set your availability"}
          </h1>
          <div className="mt-6 space-y-4">
            {step === 1 && (
              <>
                <div className="flex items-center gap-4">
                  <Avatar className="h-20 w-20">
                    <AvatarImage src={form.profile_photo_url ?? undefined} />
                    <AvatarFallback>{(form.owner_name || "A")[0]}</AvatarFallback>
                  </Avatar>
                  <label className="cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])}
                    />
                    <span className="inline-flex items-center gap-2 rounded-xl border border-input px-4 py-2 text-sm hover:bg-accent">
                      <Upload className="h-4 w-4" />
                      {uploading ? "Uploading…" : "Upload photo"}
                    </span>
                  </label>
                </div>
                <F label="Business name">
                  <Input value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} placeholder="Anaya Makeup Studio" />
                </F>
                <F label="Owner name">
                  <Input value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} placeholder="Anaya Sharma" />
                </F>
                <F label="Category">
                  <Select value={form.category} onValueChange={(v: any) => setForm({ ...form, category: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="makeup">Makeup Artist</SelectItem>
                      <SelectItem value="mehendi">Mehendi Artist</SelectItem>
                      <SelectItem value="both">Both</SelectItem>
                    </SelectContent>
                  </Select>
                </F>
                <F label="City">
                  <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Mumbai" />
                </F>
              </>
            )}

            {step === 2 && (
              <>
                <F label="Phone (WhatsApp)">
                  <Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="9876543210" />
                </F>
                <F label="Instagram username">
                  <Input value={form.instagram} onChange={(e) => setForm({ ...form, instagram: e.target.value })} placeholder="anaya.makeup" />
                </F>
                <F label="Business address (optional)">
                  <Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                </F>
                <F label="UPI ID (for payments)">
                  <Input value={form.upi_id} onChange={(e) => setForm({ ...form, upi_id: e.target.value })} placeholder="anaya@upi" />
                </F>
                <F label="Public booking link">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">bookease.app/a/</span>
                    <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: slugify(e.target.value) })} placeholder={slugify(form.business_name || form.owner_name || "your-name")} />
                  </div>
                </F>
              </>
            )}

            {step === 3 && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <F label="Working from">
                    <Input type="time" value={form.working_start} onChange={(e) => setForm({ ...form, working_start: e.target.value })} />
                  </F>
                  <F label="Working till">
                    <Input type="time" value={form.working_end} onChange={(e) => setForm({ ...form, working_end: e.target.value })} />
                  </F>
                </div>
                <F label="Available days">
                  <div className="flex flex-wrap gap-2">
                    {DAYS.map((d) => {
                      const active = form.available_days.includes(d.k);
                      return (
                        <button
                          key={d.k}
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              available_days: active
                                ? form.available_days.filter((x) => x !== d.k)
                                : [...form.available_days, d.k],
                            })
                          }
                          className={`rounded-xl border px-4 py-2 text-sm transition ${
                            active ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-accent"
                          }`}
                        >
                          {d.l}
                        </button>
                      );
                    })}
                  </div>
                </F>
              </>
            )}
          </div>

          <div className="mt-8 flex justify-between">
            <Button variant="ghost" disabled={step === 1} onClick={() => setStep(step - 1)}>Back</Button>
            {step < 3 ? (
              <Button onClick={() => setStep(step + 1)} className="bg-gradient-primary text-primary-foreground">Continue</Button>
            ) : (
              <Button onClick={save} disabled={saving} className="bg-gradient-primary text-primary-foreground">
                {saving ? "Saving…" : "Finish setup"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="mb-1.5 block">{label}</Label>
      {children}
    </div>
  );
}
