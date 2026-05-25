import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, Check } from "lucide-react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstallAppButton({
  variant = "default",
  size = "default",
  className,
}: {
  variant?: "default" | "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "lg" | "icon";
  className?: string;
}) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSHelp, setShowIOSHelp] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    if (standalone) {
      setInstalled(true);
      return;
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const iOS = /iphone|ipad|ipod/.test(ua) && !(window as any).MSStream;
    setIsIOS(iOS);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) {
    return (
      <Button variant="outline" size={size} className={className} disabled data-testid="button-install-installed">
        <Check className="h-4 w-4 mr-2" />
        Installed
      </Button>
    );
  }

  if (isIOS) {
    return (
      <div className="inline-flex flex-col items-start gap-2">
        <Button
          variant={variant}
          size={size}
          className={className}
          onClick={() => setShowIOSHelp((v) => !v)}
          data-testid="button-install-ios"
        >
          <Download className="h-4 w-4 mr-2" />
          Install Eva on iPhone
        </Button>
        {showIOSHelp && (
          <div
            className="text-xs text-muted-foreground bg-muted/50 p-3 rounded-md max-w-xs"
            data-testid="text-ios-install-help"
          >
            Tap the <strong>Share</strong> button in Safari, then choose{" "}
            <strong>"Add to Home Screen"</strong>. Eva will install like a real app.
          </div>
        )}
      </div>
    );
  }

  if (!deferred) {
    return null;
  }

  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      onClick={async () => {
        try {
          await deferred.prompt();
          const choice = await deferred.userChoice;
          if (choice.outcome === "accepted") {
            setInstalled(true);
          }
          setDeferred(null);
        } catch {
          setDeferred(null);
        }
      }}
      data-testid="button-install-app"
    >
      <Download className="h-4 w-4 mr-2" />
      Install Eva
    </Button>
  );
}
