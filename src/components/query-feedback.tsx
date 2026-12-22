import { Button } from "@/components/ui/button";

export function QueryFeedback({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error: boolean;
  retry: () => void;
}) {
  if (loading)
    return (
      <div
        role="status"
        className="mb-5 rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground"
      >
        Loading your records…
      </div>
    );
  if (error)
    return (
      <div
        role="alert"
        className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm"
      >
        <p>Could not load your records. Check your connection and try again.</p>
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  return null;
}
