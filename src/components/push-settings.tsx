import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

async function call(action: string, sub?: PushSubscription | null) {
  const { data, error } = await supabase.functions.invoke("artist-push", {
    body: { action, ...sub?.toJSON() },
  });
  if (error || !data) throw error ?? new Error();
  return data;
}
export function PushSettings() {
  const [status, setStatus] = useState("loading");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    async function init() {
      const ios =
        /iPhone|iPod|iPad/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (
        ios &&
        !matchMedia("(display-mode: standalone)").matches &&
        !(navigator as Navigator & { standalone?: boolean }).standalone
      )
        return setStatus("install");
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      )
        return setStatus("unsupported");
      if (Notification.permission === "denied") return setStatus("blocked");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      const result = await call("status", sub);
      if (active) {
        setKey(result.publicKey);
        setStatus(sub && result.enabled ? "on" : "off");
      }
    }
    init().catch(() => {
      if (active) setStatus("failed");
    });
    return () => {
      active = false;
    };
  }, []);
  async function toggle() {
    setBusy(true);
    setError(false);
    try {
      if (status === "off" && (await Notification.requestPermission()) !== "granted") {
        if (Notification.permission === "denied") setStatus("blocked");
        else setError(true);
        return;
      }
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => setTimeout(reject, 10000)),
      ]);
      const old = await reg.pushManager.getSubscription();
      if (status === "on") {
        if (old) {
          await call("disable", old);
          await old.unsubscribe();
        }
        setStatus("off");
      } else {
        if (old) await old.unsubscribe();
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: Uint8Array.from(
            atob(key.replaceAll("-", "+").replaceAll("_", "/")),
            (c) => c.charCodeAt(0),
          ),
        });
        try {
          await call("enable", sub);
        } catch (e) {
          await sub.unsubscribe();
          throw e;
        }
        setStatus("on");
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const messages: Record<string, string> = {
    loading: "Checking this device…",
    install:
      "On iPhone or iPad, add BookEase to your Home Screen in Safari. Open it from the icon and return to Settings to enable alerts.",
    unsupported: "Use Chrome on Android or the Home Screen app on iOS 16.4 or later.",
    blocked:
      "Notifications are blocked. Allow BookEase notifications in your device or browser settings, then reopen this page.",
    failed: "Couldn’t check this device. Reconnect and reload to try again.",
    on: "Notifications are on for this device.",
    off: "Notifications are off for this device.",
  };
  return (
    <Card className="studio-paper settings-section mt-6 p-5 sm:p-7">
      <h2 className="font-display text-2xl">Push notifications</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Get new online booking requests and reminders 24 hours and 2 hours before confirmed
        appointments with a start time.
      </p>
      <p className="my-3 text-sm" role="status">
        {messages[status]}
      </p>
      {(status === "on" || status === "off") && (
        <Button type="button" disabled={busy} onClick={toggle}>
          {busy ? "Updating…" : status === "on" ? "Turn off notifications" : "Enable notifications"}
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm">
          Couldn’t update notifications. Check your connection and permissions, then try again.
        </p>
      )}
    </Card>
  );
}
