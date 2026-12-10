import { useEffect, useState } from "react";
import { Download, WifiOff, X, Share } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaManager() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem("pwa_install_dismissed") === "1";
    } catch {
      return false;
    }
  });
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [isIosSafari, setIsIosSafari] = useState<boolean>(false);

  useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent || "";
    const ios = /iphone|ipad|ipod/i.test(ua);
    const safari = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
    setIsIosSafari(ios && safari);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem("pwa_install_dismissed", "1");
    } catch {
      // ignore storage errors
    }
  };

  const showInstallBanner = !isStandalone && !dismissed && (Boolean(deferredPrompt) || isIosSafari);

  return (
    <>
      {isOffline && (
        <div className="fixed top-0 inset-x-0 z-50 bg-amber-500/95 text-slate-950 px-3 py-1.5 text-xs font-semibold flex items-center justify-center gap-2 shadow-md">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>You are offline. Some live data may be unavailable until reconnected.</span>
        </div>
      )}

      {showInstallBanner && (
        <div className="fixed bottom-20 md:bottom-4 right-3 left-3 sm:left-auto sm:w-96 z-40 glass-card border-primary/40 p-3.5 shadow-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icons/icon-192x192.png"
              alt="HackVerse App"
              className="h-10 w-10 rounded-xl shrink-0 border border-primary/30"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">Install HackVerse App</p>
              {deferredPrompt ? (
                <p className="text-[11px] text-muted-foreground truncate">
                  Get instant app access & offline pass
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                  Tap <Share className="h-3 w-3 inline text-primary" /> then "Add to Home Screen"
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {deferredPrompt && (
              <Button
                size="sm"
                onClick={handleInstallClick}
                className="h-8 px-3 text-xs rounded-xl bg-gradient-to-r from-primary to-neon-blue text-primary-foreground gap-1"
              >
                <Download className="h-3.5 w-3.5" /> Install
              </Button>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={handleDismiss}
              aria-label="Dismiss install prompt"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
