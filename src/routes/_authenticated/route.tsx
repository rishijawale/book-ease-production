import {
  createFileRoute,
  Outlet,
  redirect,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { StudioTools } from "@/components/studio-tools";
import { studio } from "@/lib/operations";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  pendingMs: 250,
  pendingComponent: () => (
    <div role="status" className="grid min-h-dvh place-items-center text-sm text-muted-foreground">
      <div className="grid justify-items-center gap-3">
        <img src="/apple-touch-icon.png" alt="" width="72" height="72" className="rounded-2xl" />
        Loading BookEase…
      </div>
    </div>
  ),
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    const { admin } = await studio();
    const onAdmin = location.pathname.replace(/\/+$/, "") === "/admin";
    if (admin && !onAdmin) throw redirect({ to: "/admin", replace: true });
    if (!admin && onAdmin) throw redirect({ to: "/dashboard", replace: true });
    return { user: data.user, admin };
  },
  component: AuthedShell,
});

function AuthedShell() {
  const { admin } = Route.useRouteContext();
  return admin ? <Outlet /> : <ArtistShell />;
}

function ArtistShell() {
  const { data, isLoading } = useProfile();
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!isLoading && data && !data.profile?.onboarded && pathname !== "/onboarding") {
      nav({ to: "/onboarding", replace: true });
    }
  }, [isLoading, data, pathname, nav]);
  const { user } = Route.useRouteContext();
  return (
    <StudioTools id={user.id} settings={pathname === "/settings"}>
      <Outlet />
    </StudioTools>
  );
}
