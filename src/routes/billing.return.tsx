import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Clock3, Flower2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import {
  billingErrorMessage,
  billingRequest,
  formatIstDateTime,
  planLabel,
  type Entitlement,
  type SyncResponse,
} from "@/lib/billing";

export const Route = createFileRoute("/billing/return")({
  head: () => ({
    meta: [
      { title: "Confirming subscription — BookEase" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BillingReturn,
});

type State =
  | { kind: "syncing" }
  | { kind: "signed_out" }
  | { kind: "active"; entitlement: Entitlement }
  | { kind: "pending"; entitlement?: Entitlement; message?: string }
  | { kind: "incomplete"; entitlement?: Entitlement }
  | { kind: "error"; message: string };

function BillingReturn() {
  const qc = useQueryClient();
  const [state, setState] = useState<State>({ kind: "syncing" });

  const sync = useCallback(async () => {
    setState({ kind: "syncing" });
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      setState({ kind: "signed_out" });
      return;
    }
    try {
      const result = await billingRequest<SyncResponse>("sync");
      await qc.invalidateQueries({ queryKey: ["entitlement"] });
      const ent = result.entitlement;
      if (ent?.plan === "solo") {
        setState({ kind: "active", entitlement: ent });
      } else if (ent?.status === "pending") {
        setState({ kind: "pending", entitlement: ent, message: result.message });
      } else if (result.message) {
        setState({
          kind: "pending",
          entitlement: ent,
          message: result.message,
        });
      } else {
        setState({ kind: "incomplete", entitlement: ent });
      }
    } catch (error) {
      setState({ kind: "error", message: billingErrorMessage(error) });
    }
  }, [qc]);

  useEffect(() => {
    void sync();
  }, [sync]);

  return (
    <div className="studio-public grid min-h-screen place-items-center bg-gradient-hero px-4 py-10">
      <Card className="w-full max-w-lg rounded-3xl border-border bg-card p-6 text-center shadow-elegant sm:p-9">
        <Link
          to="/"
          className="inline-flex items-center gap-2 font-display text-2xl text-foreground"
        >
          <Flower2 className="size-7" /> BookEase
        </Link>

        <div className="mt-7">
          {state.kind === "syncing" && (
            <>
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">
                <RefreshCw className="h-6 w-6 animate-spin" />
              </div>
              <h1 className="mt-4 font-display text-3xl">Confirming your subscription…</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Checking your Cashfree mandate status with BookEase. Please wait a moment.
              </p>
            </>
          )}

          {state.kind === "signed_out" && (
            <>
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h1 className="mt-4 font-display text-3xl">Sign in to check your plan</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Your session has ended. Sign in again to confirm your Solo subscription.
              </p>
              <Button asChild className="mt-5">
                <Link to="/auth">Sign in</Link>
              </Button>
            </>
          )}

          {state.kind === "active" && (
            <>
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h1 className="mt-4 font-display text-3xl">Solo is active</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {planLabel(state.entitlement.paid_plan_id) || "Solo"} is now active on your account.
                {state.entitlement.current_period_end && (
                  <>
                    {" "}
                    Your access runs until{" "}
                    <b className="text-foreground">
                      {formatIstDateTime(state.entitlement.current_period_end)} IST
                    </b>
                    .
                  </>
                )}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button asChild className="bg-gradient-primary text-primary-foreground">
                  <Link to="/dashboard">Open dashboard</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/settings">Billing settings</Link>
                </Button>
              </div>
            </>
          )}

          {state.kind === "pending" && (
            <>
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-amber-100 text-amber-800">
                <Clock3 className="h-6 w-6" />
              </div>
              <h1 className="mt-4 font-display text-3xl">Waiting for confirmation</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {state.message ||
                  "Your Cashfree mandate is still being confirmed. If you completed the authorisation, this usually updates within a minute."}
              </p>
              {state.entitlement?.plan === "trial" && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Your 2-day free trial remains active in the meantime.
                </p>
              )}
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button onClick={() => void sync()}>
                  <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh status
                </Button>
                <Button asChild variant="outline">
                  <Link to="/settings">Billing settings</Link>
                </Button>
              </div>
            </>
          )}

          {state.kind === "incomplete" && (
            <>
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-muted text-foreground">
                <Clock3 className="h-6 w-6" />
              </div>
              <h1 className="mt-4 font-display text-3xl">Checkout not completed</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {state.entitlement?.plan === "trial"
                  ? "Your Cashfree mandate was not authorised, so no subscription was started. Your 2-day free trial is still active."
                  : "Your Cashfree mandate was not authorised, so no subscription was started. You haven't been charged."}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button asChild className="bg-gradient-primary text-primary-foreground">
                  <Link to="/pricing">Try again</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/settings">Billing settings</Link>
                </Button>
              </div>
            </>
          )}

          {state.kind === "error" && (
            <>
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-destructive/10 text-destructive">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h1 className="mt-4 font-display text-3xl">Could not confirm yet</h1>
              <p className="mt-2 text-sm text-muted-foreground">{state.message}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button onClick={() => void sync()}>
                  <RefreshCw className="mr-1.5 h-4 w-4" /> Try again
                </Button>
                <Button asChild variant="outline">
                  <Link to="/settings">Billing settings</Link>
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
