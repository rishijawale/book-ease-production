import { canonical } from "@/lib/canonical";
import { Flower2 } from "lucide-react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    links: canonical("/reset-password"),
    meta: [
      { title: "Reset password — BookEase" },
      { name: "description", content: "Set a new BookEase password." },
      { property: "og:title", content: "Reset password — BookEase" },
      { property: "og:description", content: "Set a new BookEase password." },
    ],
  }),
  component: ResetPage,
});

function ResetPage() {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();

  useEffect(() => {
    // recovery link puts a session in place; wait for it
    supabase.auth.getSession().then(({ data }) => setReady(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setReady(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <div className="studio-public bridal-backdrop grid min-h-screen place-items-center bg-gradient-hero p-6">
      <div className="studio-paper w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-elegant">
        <Flower2 aria-hidden="true" className="mb-5 size-10 text-primary"/><h1 className="font-display text-3xl">Set a new password</h1>
        <p className="mt-1 text-sm text-muted-foreground">Choose something you'll remember.</p>
        <form
          className="mt-6 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!ready) return toast.error("Reset link expired. Please request a new one.");
            setLoading(true);
            const { error } = await supabase.auth.updateUser({ password });
            setLoading(false);
            if (error) return toast.error(error.message);
            toast.success("Password updated.");
            nav({ to: "/dashboard" });
          }}
        >
          <div>
            <Label htmlFor="np">New password</Label>
            <Input id="np" type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <Button disabled={loading} className="w-full bg-gradient-primary text-primary-foreground">
            {loading ? "Saving…" : "Update password"}
          </Button>
        </form>
      </div>
    </div>
  );
}
