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
import { SupportButton } from "@/components/support-button";
import { StudioTools } from "@/components/studio-tools";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthedShell,
});

function AuthedShell() {
  const { data, isLoading } = useProfile();
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!isLoading && data && !data.profile?.onboarded && pathname !== "/onboarding") {
      nav({ to: "/onboarding", replace: true });
    }
  }, [isLoading, data, pathname, nav]);
  const { user } = Route.useRouteContext();
  if (pathname === "/admin") return <Outlet />;
  return (
    <StudioTools id={user.id} settings={pathname === "/settings"}>
      <Outlet />
      <SupportButton />
    </StudioTools>
  );
}
