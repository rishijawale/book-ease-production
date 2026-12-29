import { canonical } from "@/lib/canonical";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useProfile, profileKey } from "@/hooks/use-profile";
import { z } from "zod";
import { Flower2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const searchSchema = z.object({ mode: z.enum(["signin", "signup", "forgot"]).optional() });

export const Route = createFileRoute("/auth")({
  validateSearch: (s) => searchSchema.parse(s),
  head: () => ({
    links: canonical("/auth"),
    meta: [
      { title: "Sign in — BookEase" },
      { name: "description", content: "Sign in to your BookEase studio." },
      { property: "og:title", content: "Sign in — BookEase" },
      { property: "og:description", content: "Access your BookEase studio." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { mode } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: account, error: profileError, refetch } = useProfile();
  const [googleLoading, setGoogleLoading] = useState(false);
  const initial = mode ?? "signin";
  const [authMode, setAuthMode] = useState(initial);

  useEffect(() => {
    if (account?.user) {
      navigate({ to: account.profile?.onboarded ? "/dashboard" : "/onboarding", replace: true });
    }
  }, [account, navigate]);

  return (
    <div className="grid studio-public min-h-screen bg-gradient-hero lg:grid-cols-2">
      <div className="bridal-panel studio-wine hidden flex-col justify-between p-12 lg:flex">
        <Link to="/" className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-primary text-primary-foreground shadow-elegant">
            <Flower2 className="h-4 w-4" />
          </div>
          <span className="font-display text-2xl">BookEase</span>
        </Link>
        <div className="max-w-md">
          <p className="font-display text-4xl leading-tight">
            "Booking a bride used to take an hour of texts. Now it's under a minute."
          </p>
          <p className="mt-4 text-sm text-[#f5dabc]/85">— Anaya, Bridal Makeup Artist, Delhi</p>
        </div>
        <div className="text-xs text-[#f5dabc]/70">© {new Date().getFullYear()} BookEase</div>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-9 shadow-elegant">
          <div className="mb-6 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-elegant">
              <Flower2 className="h-5 w-5" />
            </div>
            <h1 className="mt-4 font-display text-4xl">Welcome</h1>
            <p className="text-sm text-muted-foreground">Your studio, all in one place.</p>
          </div>

          <Button
            variant="outline"
            className="w-full gap-2"
            disabled={googleLoading}
            onClick={async () => {
              setGoogleLoading(true);
              try {
              const { error } = await supabase.auth.signInWithOAuth({
                provider: "google",
                options: {
                  redirectTo: window.location.origin + "/auth",
                },
              });
              if (error) {
                toast.error(error.message ?? "Google sign-in failed");
                return;
              }
              await qc.invalidateQueries({ queryKey: profileKey });
              } catch {
                toast.error("Google sign-in could not finish. Please try again.");
              } finally {
                setGoogleLoading(false);
              }
            }}
          >
            <GoogleIcon />
            {googleLoading ? "Connecting…" : authMode === "signup" ? "Sign up with Google" : "Continue with Google"}
          </Button>
          {profileError && <div role="alert" className="mt-4 text-sm text-destructive">
            Your profile could not load. Please try again.
            <Button variant="link" onClick={() => refetch()}>Retry profile</Button>
          </div>}

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            or
            <div className="h-px flex-1 bg-border" />
          </div>

          <Tabs value={authMode} onValueChange={(value) => setAuthMode(value as "signin" | "signup")}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Sign in</TabsTrigger>
              <TabsTrigger value="signup">Create</TabsTrigger>
            </TabsList>
            <TabsContent value="signin" className="mt-4">
              <SignInForm />
            </TabsContent>
            <TabsContent value="signup" className="mt-4">
              <SignUpForm />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

function SignInForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [forgot, setForgot] = useState(false);
  const nav = useNavigate();

  if (forgot) return <ForgotForm onBack={() => setForgot(false)} />;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        setLoading(false);
        if (error) return toast.error(error.code === "invalid_credentials"
          ? "Email or password is incorrect. If you joined with Google, use Continue with Google, or choose Forgot? to set a password."
          : error.message);
        toast.success("Welcome back!");
        nav({ to: "/dashboard" });
      }}
    >
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <button type="button" className="text-xs text-primary hover:underline" onClick={() => setForgot(true)}>
            Forgot?
          </button>
        </div>
        <Input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <Button type="submit" disabled={loading} className="w-full bg-gradient-primary text-primary-foreground">
        {loading ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

function SignUpForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const nav = useNavigate();

  if (confirmationEmail) return <div className="space-y-4" role="status">
    <h2 className="font-display text-2xl">Check your email</h2>
    <p className="text-sm text-muted-foreground">If this is a new account, a confirmation link has been sent to {confirmationEmail}. Open it to finish setting up your studio.</p>
    <p className="text-sm text-muted-foreground">Already registered? Use Sign in. If you joined with Google, use Continue with Google instead.</p>
    <Button variant="outline" onClick={() => setConfirmationEmail("")}>Back to create account</Button>
  </div>;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        const { error, data } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + "/auth",
            data: { full_name: name },
          },
        });
        setLoading(false);
        if (error) return toast.error(error.message);
        if (data.session) {
          toast.success("Account created!");
          nav({ to: "/onboarding" });
        } else {
          setConfirmationEmail(email);
          toast.success("Check your email to confirm your account.");
        }
      }}
    >
      <div>
        <Label htmlFor="name">Your name</Label>
        <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="email2">Email</Label>
        <Input id="email2" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="password2">Password</Label>
        <Input id="password2" type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <Button type="submit" disabled={loading} className="w-full bg-gradient-primary text-primary-foreground">
        {loading ? "Creating…" : "Create account"}
      </Button>
    </form>
  );
}

function ForgotForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password",
        });
        setLoading(false);
        if (error) return toast.error(error.message);
        toast.success("Password reset link sent to your email.");
        onBack();
      }}
    >
      <div>
        <Label htmlFor="fe">Email</Label>
        <Input id="fe" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <Button disabled={loading} className="w-full bg-gradient-primary text-primary-foreground">
        {loading ? "Sending…" : "Send reset link"}
      </Button>
      <button type="button" onClick={onBack} className="w-full text-xs text-muted-foreground hover:underline">
        Back to sign in
      </button>
    </form>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.5 2.5 30 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.9 6.1C12.4 13.2 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.7-.2-3.3-.5-4.9H24v9.3h12.7c-.6 3-2.3 5.5-4.9 7.2l7.6 5.9c4.4-4 6.9-10 6.9-17.5z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-3.7-13.5-8.9l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}
