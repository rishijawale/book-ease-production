import { LifeBuoy } from "lucide-react";
import { useEntitlements } from "@/hooks/use-entitlements";
import { SUPPORT_EMAIL } from "@/components/legal-page";

export function SupportButton() {
  const { data: entitlement } = useEntitlements();
  if (entitlement?.plan !== "solo") return null;

  return (
    <a
      href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("BookEase Solo Support")}`}
      aria-label="Contact Solo Support"
      className="fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-border bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-elegant transition-transform hover:scale-105 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:bottom-6 lg:right-6"
    >
      <LifeBuoy className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Support</span>
    </a>
  );
}
