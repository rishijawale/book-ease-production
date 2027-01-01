import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

type InstallEvent = Event & { prompt(): Promise<unknown> };
const InstallContext = createContext<(() => void) | null>(null);

export function InstallProvider({ children }: { children: ReactNode }) {
  const [platform, setPlatform] = useState<"ios" | "android" | null>(null);
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [help, setHelp] = useState(false);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => console.warn("BookEase offline screen unavailable"));
    }
    const ios =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios) setPlatform("ios");
    else if (/Android/i.test(navigator.userAgent)) setPlatform("android");
    const standalone = window.matchMedia("(display-mode: standalone)");
    const sync = () =>
      setInstalled(
        standalone.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone,
      );
    const connectivity = () => setOffline(!navigator.onLine);
    const { data: auth } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && "serviceWorker" in navigator) {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.pushManager?.getSubscription())
          .then((sub) => sub?.unsubscribe())
          .catch(() => undefined);
      }
    });
    const ready = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
    };
    const done = () => {
      setInstalled(true);
      setPrompt(null);
      setHelp(false);
    };
    sync();
    connectivity();
    standalone.addEventListener("change", sync);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    window.addEventListener("online", connectivity);
    window.addEventListener("offline", connectivity);
    return () => {
      standalone.removeEventListener("change", sync);
      auth.subscription.unsubscribe();
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
    };
  }, []);
  function install() {
    if (!prompt) return setHelp(true);
    setPrompt(null);
    void prompt.prompt().catch(() => setHelp(true));
  }
  return (
    <InstallContext.Provider value={!installed && (platform || prompt) ? install : null}>
      {children}
      {offline && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-[100] bg-[#42022b] p-2 text-center text-sm text-white"
        >
          You’re offline. Reconnect before saving changes.
        </div>
      )}
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Install BookEase</DialogTitle>
            <DialogDescription>Open BookEase from your home screen.</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed">
            {platform === "ios" ? (
              <>
                <li>
                  Open bookease.live in Safari and tap <strong>Share</strong> in the toolbar or
                  menu.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.
                </li>
              </>
            ) : (
              <>
                <li>Open bookease.live in Chrome and tap the three-dot menu.</li>
                <li>
                  Choose <strong>Add to Home screen</strong> or <strong>Install app</strong>.
                </li>
                <li>
                  Select <strong>Install</strong> when prompted.
                </li>
              </>
            )}
          </ol>
        </DialogContent>
      </Dialog>
    </InstallContext.Provider>
  );
}

export function InstallButton() {
  const install = useContext(InstallContext);
  return install ? (
    <button
      type="button"
      onClick={install}
      className="mt-2 inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-[#42022b]/20 bg-[#fffaf5] px-4 text-sm font-semibold text-[#42022b] hover:bg-white"
    >
      <Download size={16} aria-hidden /> Install BookEase
    </button>
  ) : null;
}
