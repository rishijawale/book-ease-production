import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { studio } from "@/lib/operations";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
export function StudioTools({
  id,
  settings,
  children,
}: {
  id: string;
  settings: boolean;
  children: ReactNode;
}) {
  const q = useQuery({
    queryKey: ["studio-tools", id],
    queryFn: () => studio(),
    refetchInterval: 60000,
    retry: 1,
  });
  const [busy, setBusy] = useState(false);
  const d = q.data;
  if (d && !d.admin && (d.paused || d.maintenance))
    return (
      <main className="mx-auto max-w-lg space-y-5 p-12">
        <h1 className="text-3xl">{d.paused ? "Studio access paused" : "BookEase maintenance"}</h1>
        <p>{d.notice || "Please contact support or check back later."}</p>
        <a href="/contact">Contact support</a> ·{" "}
        <button onClick={() => supabase.auth.signOut().then(() => location.assign("/auth"))}>
          Sign out
        </button>
      </main>
    );
  return (
    <>
      {d?.notice && (
        <aside className="bg-primary p-3 text-center text-primary-foreground">{d.notice}</aside>
      )}
      {settings && d && (d.support || d.promos || d.tickets?.length) ? (
        <details className="mx-auto max-w-3xl space-y-3 border-b p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Support requests & Solo codes</summary>
          {(["ticket", "redeem"] as const).map(
            (op) =>
              (op === "ticket" ? d.support : d.promos) && (
                <form
                  key={op}
                  className="flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    setBusy(true);
                    try {
                      await studio(op, String(new FormData(f).get("value")));
                      f.reset();
                      toast.success(op === "ticket" ? "Request submitted" : "Solo activated");
                      if (op === "redeem") location.reload();
                      else await q.refetch();
                    } catch (err) {
                      toast.error((err as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <input
                    required
                    name="value"
                    maxLength={op === "ticket" ? 1000 : 32}
                    placeholder={op === "ticket" ? "Describe the issue" : "Solo code"}
                    aria-label={op === "ticket" ? "Support request" : "Solo code"}
                    className="min-w-0 grow rounded border p-2"
                  />
                  <button disabled={busy}>
                    {op === "ticket" ? "Request help" : "Redeem code"}
                  </button>
                </form>
              ),
          )}
          {d.tickets?.map((t) => (
            <p key={t.id}>
              {t.body}
              <br />
              <strong>{t.reply || "Awaiting response"}</strong>
            </p>
          ))}
        </details>
      ) : null}
      {children}
    </>
  );
}
