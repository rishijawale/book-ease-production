import { SupportButton } from "@/components/support-button";
import "./atelier.css";

import { Portrait } from "./studio-portrait";
import { Link, useLocation, useRouter } from "@tanstack/react-router";
import {
  LayoutGrid,
  BookOpen,
  Scissors,
  Flower2,
  ChevronsLeft,
  CalendarDays,
  Users,
  Wallet,
  Settings,
  LogOut,
  Menu,
  Plus,
  ExternalLink,
  CalendarCheck2,
  Copy,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BookingDialog } from "@/components/booking-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";
import { useProfile } from "@/hooks/use-profile";
import { useEntitlements } from "@/hooks/use-entitlements";
import { PlanBanner } from "@/components/plan-banner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { hasAdminAccess } from "@/lib/admin";

export const studioNav = [
  ["Dashboard", LayoutGrid, "/dashboard"],
  ["Bookings", BookOpen, "/bookings"],
  ["Calendar", CalendarDays, "/calendar"],
  ["Clients", Users, "/clients"],
  ["Payments", Wallet, "/payments"],
  ["Services", Scissors, "/services"],
] as const;

const nav = [
  ...studioNav.map(([label, icon, to]) => ({ label, icon, to })),
  { to: "/settings", label: "Settings", icon: Settings } as const,
];
export function StudioRail({
  short,
  fold,
  reset,
}: {
  short: boolean;
  fold: (next: boolean) => void;
  reset?: () => void;
}) {
  const { data } = useProfile();
  const profile = data?.profile;
  const admin = useQuery({
    queryKey: ["admin-access", data?.user?.id],
    queryFn: hasAdminAccess,
    enabled: !!data?.user?.id,
    staleTime: 300_000,
    retry: false,
  });
  const { pathname } = useLocation();
  const links = studioNav.map(([label, Icon, to]) => (
    <Link
      key={to}
      to={to}
      onClick={to === "/dashboard" ? reset : undefined}
      aria-current={pathname === to ? "page" : undefined}
      aria-label={label}
      title={label}
    >
      <Icon />
      <span>{label}</span>
    </Link>
  ));
  const avatar = profile?.profile_photo_url ? (
    <img className="portrait object-cover" src={profile.profile_photo_url} alt="" />
  ) : (
    <Portrait i={3} />
  );
  return (
    <aside>
      <Link className="brand" to="/dashboard" onClick={reset} aria-label="BookEase">
        <Flower2 />
        <span>BookEase</span>
      </Link>
      <button
        className="fold"
        aria-label="Toggle sidebar"
        aria-expanded={!short}
        onClick={() => fold(!short)}
      >
        <ChevronsLeft />
      </button>
      <nav aria-label="Main navigation">
        {links}
        {admin.data && (
          <Link to="/admin" aria-label="BookEase admin" title="BookEase admin">
            <ShieldCheck />
            <span>Admin</span>
          </Link>
        )}
      </nav>
      <Link
        to="/settings"
        className="settings"
        aria-current={pathname === "/settings" ? "page" : undefined}
        aria-label="Settings"
      >
        <Settings />
        <span>Settings</span>
      </Link>
      <div className="me">
        {avatar}
        <span>
          {profile?.business_name}
          <small>{profile?.owner_name}</small>
        </span>
        <SignOutBtn />
      </div>
    </aside>
  );
}
function SidebarInner({ onNavigate }: { onNavigate?: () => void }) {
  const { data } = useProfile();
  const admin = useQuery({
    queryKey: ["admin-access", data?.user?.id],
    queryFn: hasAdminAccess,
    enabled: !!data?.user?.id,
    staleTime: 300_000,
    retry: false,
  });
  const { data: entitlement } = useEntitlements();
  const canUsePublicPage = entitlement ? entitlement.has_solo_access : true;
  const p = data?.profile;
  const publicUrl = p?.slug
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/a/${p.slug}`
    : null;

  return (
    <div className="studio-sidebar flex h-full flex-col bg-sidebar">
      <div className="flex h-16 items-center border-b border-sidebar-border px-5">
        <Link to="/dashboard" className="flex items-center gap-2.5" onClick={onNavigate}>
          <div className="grid size-8 place-items-center text-primary">
            <CalendarCheck2 className="h-5 w-5" />
          </div>
          <span className="font-display text-2xl font-normal tracking-tight text-foreground">
            BookEase
          </span>
        </Link>
      </div>

      <nav aria-label="Main navigation" className="min-h-0 flex-1 overflow-y-auto px-3 py-5">
        <ul className="space-y-1">
          {nav.map((item) => (
            <NavItem key={item.to} {...item} onNavigate={onNavigate} />
          ))}
          {admin.data && (
            <NavItem to="/admin" label="Admin" icon={ShieldCheck} onNavigate={onNavigate} />
          )}
        </ul>
      </nav>

      <div className="border-t border-sidebar-border p-3 space-y-2.5">
        {publicUrl && canUsePublicPage && (
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(publicUrl);
                toast.success("Booking link copied");
              } catch {
                toast.error("Could not copy. Open your public page to share its address.");
              }
            }}
          >
            <span className="truncate text-muted-foreground">/a/{p?.slug}</span>
            <Copy className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>
        )}
        {publicUrl && !canUsePublicPage && (
          <Link
            to="/pricing"
            onClick={onNavigate}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <span className="truncate text-muted-foreground">Booking page · Solo</span>
            <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </Link>
        )}
        <div className="flex items-center gap-2.5 px-1 py-1">
          <Avatar className="h-8 w-8 border border-border">
            <AvatarImage src={p?.profile_photo_url ?? undefined} />
            <AvatarFallback className="bg-muted text-xs font-medium text-foreground">
              {(p?.owner_name ?? "U")[0]?.toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-foreground">
              {p?.owner_name ?? "You"}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              {p?.business_name ?? ""}
            </div>
          </div>
          <SignOutBtn />
        </div>
      </div>
    </div>
  );
}

function NavItem({
  to,
  label,
  icon: Icon,
  onNavigate,
}: {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  const active = pathname.startsWith(to);
  return (
    <li>
      <Link
        to={to}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        className={`flex items-center gap-2.5 rounded-full px-4 py-2.5 text-sm font-medium transition-colors ${
          active
            ? "bg-sidebar-primary text-sidebar-primary-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.75} />
        {label}
      </Link>
    </li>
  );
}

export function SignOutBtn() {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-7 w-7 text-muted-foreground hover:text-foreground"
      onClick={async () => {
        await qc.cancelQueries();
        qc.clear();
        await supabase.auth.signOut();
        router.navigate({ to: "/auth", replace: true });
      }}
      aria-label="Sign out"
    >
      <LogOut className="h-3.5 w-3.5" />
    </Button>
  );
}

export function MobileNavigation() {
  const { pathname } = useLocation();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <nav aria-label="Studio shortcuts" className="studio-dock lg:hidden">
        {["/dashboard", "/calendar", "create", "/bookings", "/clients"].map((path) => {
          if (path === "create")
            return (
              <button
                key={path}
                type="button"
                aria-label="New booking"
                aria-haspopup="dialog"
                onClick={() => setCreating(true)}
              >
                <Plus aria-hidden size={24} />
              </button>
            );
          const item = nav.find((entry) => entry.to === path)!;
          return (
            <Link key={path} to={item.to} aria-current={pathname === path ? "page" : undefined}>
              <item.icon size={20} aria-hidden />
              {path === "/dashboard" ? "Home" : item.label}
            </Link>
          );
        })}
      </nav>
      {creating && <BookingDialog open onOpenChange={setCreating} />}
    </>
  );
}

export function AppShell({
  children,
  title,
  action,
}: {
  children: ReactNode;
  title?: string;
  action?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [short, fold] = useState(false);
  const { data } = useProfile();
  const { data: entitlement } = useEntitlements();
  const canUsePublicPage = entitlement ? entitlement.has_solo_access : true;
  const publicUrl = data?.profile?.slug ? `/a/${data.profile.slug}` : null;
  return (
    <div className={"studio-pages" + (short ? " collapsed" : "")}>
      <div className={"atelier studio-rail" + (short ? " compact" : "")}>
        <StudioRail short={short} fold={fold} />
      </div>
      <div className="studio-content">
        <header className="studio-heading">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 border-sidebar-border bg-sidebar p-0">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SidebarInner onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <div className="min-w-0 flex-1">
            {title && <h1 className="truncate font-display font-normal">{title}</h1>}
          </div>
          {publicUrl && canUsePublicPage && (
            <a
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:inline-flex"
            >
              Booking page <ExternalLink className="h-3 w-3 text-muted-foreground" />
            </a>
          )}
          {publicUrl && !canUsePublicPage && (
            <Link
              to="/pricing"
              className="hidden items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:inline-flex"
            >
              Booking page · Solo <Lock className="h-3 w-3 text-muted-foreground" />
            </Link>
          )}
          {publicUrl && canUsePublicPage && (
            <Button
              size="icon"
              className="hidden sm:flex"
              variant="outline"
              aria-label="Copy booking link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    new URL(publicUrl, window.location.origin).href,
                  );
                  toast.success("Booking link copied");
                } catch {
                  toast.error(
                    "Could not copy the link. Open your booking page to share its address.",
                  );
                }
              }}
            >
              <Copy />
            </Button>
          )}
          {action}
          <Link to="/settings" aria-label="Studio profile" className="studio-profile">
            {data?.profile?.profile_photo_url ? (
              <img className="portrait" src={data.profile.profile_photo_url} alt="" />
            ) : (
              <Portrait i={3} />
            )}
          </Link>
        </header>
        <PlanBanner />
        <main className="studio-body">
          {children}
          <SupportButton />
        </main>
        <MobileNavigation />
      </div>
    </div>
  );
}
