import { ShieldAlert, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface VpnModeBannerProps {
  onRetry: () => void;
  isRetrying: boolean;
  onDismiss?: () => void;
}

export function VpnModeBanner({ onRetry, isRetrying, onDismiss }: VpnModeBannerProps) {
  return (
    <div
      data-testid="vpn-mode-banner"
      role="status"
      aria-live="polite"
      className="shrink-0 mx-3.5 my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-xs text-foreground"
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

      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={onRetry}
          disabled={isRetrying}
          className="gap-1.5 h-7 px-2.5 text-xs bg-background hover:bg-muted cursor-pointer"
        >
          <RefreshCw className={`h-3 w-3 ${isRetrying ? "animate-spin" : ""}`} />
          {isRetrying ? "Verificando…" : "Reintentar acceso completo"}
        </Button>

        {onDismiss && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onDismiss}
            aria-label="Ocultar aviso de modo VPN"
            title="Ocultar aviso (seguirá indicado en la barra superior)"
            className="gap-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-background/60 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ocultar</span>
          </Button>
        )}
      </div>
    </div>
  );
}
