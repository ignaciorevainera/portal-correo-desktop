import { ShieldAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface VpnModeBannerProps {
  onRetry: () => void;
  isRetrying: boolean;
}

export function VpnModeBanner({ onRetry, isRetrying }: VpnModeBannerProps) {
  return (
    <div
      data-testid="vpn-mode-banner"
      role="status"
      aria-live="polite"
      className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-warning/40 bg-warning/15 px-3.5 py-2 text-xs text-foreground"
    >
      <div className="flex min-w-0 items-center gap-2">
        <ShieldAlert
          className="h-4 w-4 shrink-0 text-warning"
          aria-hidden="true"
        />
        <span className="font-semibold">Modo VPN limitado:</span>
        <span className="text-muted-foreground">
          diagnóstico de red activo. SQL, VNC, NetBIOS y consultas AD no están disponibles por VPN.
        </span>
      </div>

      <Button
        type="button"
        variant="outline"
        size="xs"
        onClick={onRetry}
        disabled={isRetrying}
        className="shrink-0 gap-1.5 h-7 px-2.5 text-xs bg-background hover:bg-muted cursor-pointer"
      >
        <RefreshCw className={`h-3 w-3 ${isRetrying ? "animate-spin" : ""}`} />
        {isRetrying ? "Verificando…" : "Reintentar acceso completo"}
      </Button>
    </div>
  );
}
