import { Link } from "@tanstack/react-router";

const legalLinks = [
  { to: "/pricing", label: "Pricing" },
  { to: "/terms", label: "Terms & Conditions" },
  { to: "/refunds", label: "Refunds & Cancellations" },
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/contact", label: "Contact Us" },
] as const;

export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav
      aria-label="Policies and pricing"
      className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-2 ${className}`}
    >
      {legalLinks.map((link) => (
        <Link key={link.to} to={link.to} className="hover:text-primary hover:underline">
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
