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
      className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      <LifeBuoy className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Support</span>
    </a>
  );
}
