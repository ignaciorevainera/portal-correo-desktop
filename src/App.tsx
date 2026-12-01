import React, { useState, useEffect, useRef, useMemo } from "react";
import { ThemeProvider } from "./context/ThemeContext";
import { Topbar } from "./components/Topbar";
import { TerminalIdentity } from "./components/TerminalIdentity";
import { TerminalDetailsGrid } from "./components/TerminalDetailsGrid";
import { ActivityPanel } from "./components/ActivityPanel";
import { NetUserChooserDialog } from "./components/NetUserChooserDialog";
import { QuickActionsBar } from "./components/QuickActionsBar";
import {
  LivePingConsole,
  DiagnosticCommandEvent,
} from "./components/LivePingConsole";
import { OperatorContextMenu } from "./components/OperatorContextMenu";
import {
  ContextMenu,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
const SubnetScannerDrawer = React.lazy(() =>
  import("./components/SubnetScannerDrawer").then((m) => ({
    default: m.SubnetScannerDrawer,
  })),
);
const SettingsModal = React.lazy(() =>
  import("./components/SettingsModal").then((m) => ({
    default: m.SettingsModal,
  })),
);
import { BlockedScreen } from "./components/BlockedScreen";
import { VpnModeBanner } from "./components/VpnModeBanner";
import {
  addAlertToTerminal,
  closeAlertOnTerminal,
} from "./services/terminalService";
import {
  searchTerminalUnified,
  launchVncClient,
  launchMsraClient,
  probeRemoteStatus,
  launchSmartRemoteClient,
  RemoteProbeResult,
  openExternalUrl,
  subscribeToAutofocusSearch,
  stopDiagnosticCommand,
  DiagnosticCommandType,
  checkSecurityGateStatus,
  retrySecurityGate,
  GateStatus,
  checkIsAdmin,
  stopPing,
  loadUiPreferences,
  saveUiPreferences,
  setMonitorTarget,
  openMonitorCurrent,
  subscribeToMonitorNotice,
  subscribeToMonitorRemoteResult,
  isMonitorShortcutRegistered,
} from "./services/electronClient";
import { TerminalData } from "./types/terminal";
import { Search, SearchX, RotateCcw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { Kbd } from "@/components/ui/kbd";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { PORTAL_MDA_URL, RESET_QUEUE_MESSAGE } from "@/lib/constants";
import {
  classifySearch,
  isIpAddress,
  isValidUsername,
  splitUsernames,
} from "@/lib/usernames";
import { updateRecentSearchKind } from "@/lib/recentSearches";
import { loadDefaultPingMode, loadDefaultTextScale, saveDefaultTextScale, loadDefaultHighContrast, saveDefaultHighContrast } from "@/lib/preferences";
import { getNextTextScale, getPrevTextScale, applyTextScale } from "@/lib/textScale";
import { applyHighContrastClass } from "@/lib/highContrast";
import { APP_VERSION } from "@/lib/appVersion";
import { deriveSiteTargets } from "@/utils/siteTargets";
import { useAutoUpdateNotifier } from "./hooks/useAutoUpdateNotifier";

export default function App(): React.JSX.Element {
  const [selectedPc, setSelectedPc] = useState<string>("");
  const [searchNonce, setSearchNonce] = useState(0);
  const [terminal, setTerminal] = useState<TerminalData | null>(null);
  const [notFoundTerm, setNotFoundTerm] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isPinging, setIsPinging] = useState(false);
  const [consoleOpenSignal, setConsoleOpenSignal] = useState(0);
  const [pingMode, setPingMode] = useState<"standard" | "infinite">("standard");
  const [pingTarget, setPingTarget] = useState<string>("");
  const [pingLinePrefix, setPingLinePrefix] = useState<string | undefined>(undefined);
  const [activeDiagnostic, setActiveDiagnostic] =
    useState<DiagnosticCommandEvent | null>(null);
  const [isAccountChooserOpen, setIsAccountChooserOpen] = useState(false);
  const [accountQuery, setAccountQuery] = useState<string | null>(null);
  const [isRefreshingUptime, setIsRefreshingUptime] = useState(false);
  // Alertas/Reseteos: oculto por defecto, visible solo para administradores.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    checkIsAdmin().then((v) => {
      if (active) setIsAdmin(v);
    });
    return () => {
      active = false;
    };
  }, []);
  const [remoteProbe, setRemoteProbe] = useState<RemoteProbeResult | null>(
    null,
  );
  const [isProbingRemote, setIsProbingRemote] = useState<boolean>(false);
  const [isSubnetDrawerOpen, setIsSubnetDrawerOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [gate, setGate] = useState<GateStatus>(() => {
    const hasElectronBridge =
      typeof window !== "undefined" &&
      Boolean((window as any).electronAPI?.getSecurityStatus);
    if (!hasElectronBridge) {
      return {
        status: "READY",
        code: "AUTHORIZED",
        message: "",
        source: "dev",
        configPath: "",
      };
    }
    return {
      status: "CHECKING",
      code: "AUTHORIZED",
      message: "Verificando acceso corporativo...",
      source: "none",
      configPath: "",
    };
  });
  const [isRetryingGate, setIsRetryingGate] = useState(false);
  const [isVpnBannerDismissed, setIsVpnBannerDismissed] = useState(false);

  useEffect(() => {
    let cancelado = false;
    checkSecurityGateStatus()
      .then((estado) => {
        if (!cancelado) setGate(estado);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  const handleRetryGate = async () => {
    setIsRetryingGate(true);
    try {
      const nextGate = await retrySecurityGate();
      setGate(nextGate);
      if (nextGate.status !== "LIMITED") {
        setIsVpnBannerDismissed(false);
      }
    } finally {
      setIsRetryingGate(false);
    }
  };

  // Inicialización de escala de texto y alto contraste desde almacenamiento
  const [appTextScale, setAppTextScale] = useState(loadDefaultTextScale);

  // Verificación diferida de actualizaciones en segundo plano con notificación Toast interactiva
  useAutoUpdateNotifier({
    isGateReady: gate?.status === "READY",
    delayMs: 4000,
    enableToast: true,
  });

  useEffect(() => {
    applyTextScale(loadDefaultTextScale());
    applyHighContrastClass(loadDefaultHighContrast());

    // Sincronizar preferencias del proceso principal si existen
    loadUiPreferences()
      .then((prefs) => {
        if (prefs) {
          if (prefs.textScale) {
            setAppTextScale(prefs.textScale);
            saveDefaultTextScale(prefs.textScale);
            applyTextScale(prefs.textScale);
          }
          if (typeof prefs.highContrast === "boolean") {
            saveDefaultHighContrast(prefs.highContrast);
            applyHighContrastClass(prefs.highContrast);

          }
        }
      })
      .catch(() => {});
  }, []);

  const mainRef = useRef<HTMLElement>(null);

  const accountUsers = useMemo(
    () => splitUsernames(terminal?.userNt),
    [terminal?.userNt],
  );

  useEffect(() => {
    // Listen to Global Hotkey Autofocus Search (Ctrl+Space from background)
    const unsubHotkey = subscribeToAutofocusSearch((payload) => {
      window.dispatchEvent(
        new CustomEvent("pcd:app-autofocus-search", { detail: payload }),
      );
      if (payload.autoSearch && payload.query) {
        handleSelectTerminal(payload.query);
      }
    });

    return () => {
      unsubHotkey();
    };
  }, []);

  useEffect(() => {
    if (terminal?.ip) {
      setMonitorTarget({
        target: terminal.ip,
        label: terminal.pc || terminal.ip,
      });
    } else {
      setMonitorTarget(null);
    }
  }, [terminal?.ip, terminal?.pc]);

  useEffect(() => {
    const unsubscribeNotice = subscribeToMonitorNotice((notice) => {
      if (notice.kind === "limit") {
        toast.warning("Máximo de monitores alcanzado", {
          description: notice.message,
        });
        return;
      }
      toast.error("No se pudo abrir el monitor", {
        description: notice.message,
      });
    });

    const unsubscribeRemote = subscribeToMonitorRemoteResult((result) => {
      if (result.success) {
        if (result.methodUsed === "vnc") {
          toast.success(
            result.message ||
              `VNC iniciado hacia ${result.target ?? "el equipo"}`,
          );
        } else if (result.methodUsed === "msra") {
          toast.info(
            result.message ||
              `Asistencia Remota iniciada hacia ${result.target ?? "el equipo"}`,
          );
        } else {
          toast.success(result.message || "Conexión remota iniciada");
        }
        return;
      }
      toast.error(result.message || "Sin acceso remoto directo", {
        duration: 10000,
      });
    });

    return () => {
      unsubscribeNotice();
      unsubscribeRemote();
    };
  }, []);

  useEffect(() => {
    const handleMonitorShortcut = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === "Space") {
        event.preventDefault();
        // Si el proceso principal registró el atajo global, él abre el monitor;
        // el fallback local solo actúa cuando no hay atajo global activo.
        isMonitorShortcutRegistered()
          .then((registered) => {
            if (!registered) {
              openMonitorCurrent().catch(() => {});
            }
          })
          .catch(() => {});
      }
    };

    window.addEventListener("keydown", handleMonitorShortcut);
    return () =>
      window.removeEventListener("keydown", handleMonitorShortcut);
  }, []);

  const handleProbeRemote = async (ipOrHost: string) => {
    setIsProbingRemote(true);
    try {
      const probeRes = await probeRemoteStatus(ipOrHost);
      setRemoteProbe(probeRes);
    } catch {
      setRemoteProbe(null);
    } finally {
      setIsProbingRemote(false);
    }
  };

  useEffect(() => {
    if (!selectedPc) {
      setTerminal(null);
      setNotFoundTerm(null);
      setRemoteProbe(null);
      setActiveDiagnostic(null);
      setIsPinging(false);
      return;
    }

    if (classifySearch(selectedPc) === "account") {
      setTerminal(null);
      setNotFoundTerm(null);
      setRemoteProbe(null);
      setIsPinging(false);
      setIsLoading(false);
      setAccountQuery(selectedPc);
      runNetUser(selectedPc);
      return;
    }

    setIsLoading(true);
    setActiveDiagnostic(null);
    setNotFoundTerm(null);

    searchTerminalUnified(selectedPc)
      .then((res) => {
        if (!res.data) {
          setTerminal(null);
          setNotFoundTerm(selectedPc);
          setRemoteProbe(null);
          setIsPinging(false);
          setIsLoading(false);
          return;
        }

        setTerminal(res.data);
        setIsLoading(false);
        if (mainRef.current) {
          mainRef.current.scrollTop = 0;
        }
        if (res.data.ip) {
          // El modo sale de Ajustes en cada carga: cambiarlo aplica a la
          // siguiente búsqueda sin recargar la ventana.
          setPingMode(loadDefaultPingMode());
          setPingTarget(res.data.ip);
          setPingLinePrefix(undefined);
          setIsPinging(true);
          handleProbeRemote(res.data.ip);
        } else {
          setRemoteProbe(null);
          setIsPinging(false);
        }
      })
      .catch(() => {
        if (isValidUsername(selectedPc)) {
          updateRecentSearchKind(selectedPc, "account");
          setTerminal(null);
          setNotFoundTerm(null);
          setRemoteProbe(null);
          setIsPinging(false);
          setIsLoading(false);
          setAccountQuery(selectedPc);
          runNetUser(selectedPc);
          return;
        }

        setTerminal(null);
        setNotFoundTerm(selectedPc);
        setIsLoading(false);
        setRemoteProbe(null);
        setIsPinging(false);
      });
  }, [selectedPc, searchNonce]);

  const handleClearSearch = (): void => {
    setSelectedPc("");
    setTerminal(null);
    setNotFoundTerm(null);
    setPingLinePrefix(undefined);
    setIsPinging(false);
    setActiveDiagnostic(null);
    setRemoteProbe(null);
    setIsProbingRemote(false);
    setAccountQuery(null);
    setIsAccountChooserOpen(false);
  };

  const handleStartPing = (
    mode: "standard" | "infinite" = "standard",
    target?: string,
    prefix?: string,
  ) => {
    setActiveDiagnostic(null);
    setPingMode(mode);
    setPingTarget(target || terminal?.ip || "");
    setPingLinePrefix(prefix);
    setIsPinging(true);
    setConsoleOpenSignal((prev) => prev + 1);
  };

  const handleLaunchSitePing = (
    targetType: "router" | "server",
    mode: "standard" | "infinite" = "standard",
  ) => {
    if (!terminal?.ip) return;
    const targets = deriveSiteTargets(terminal.ip);
    const targetIp =
      targetType === "router" ? targets.routerIp : targets.serverIp;
    if (!targetIp) return;
    if (isPinging && pingTarget === targetIp && pingMode === mode) {
      setIsPinging(false);
      return;
    }
    const prefix =
      targetType === "router" ? "[ROUTER .250]" : "[SERVIDOR .231]";
    handleStartPing(mode, targetIp, prefix);
  };

  // Sólo ping al equipo buscado: los enlaces del sitio se disparan desde la barra.
  const handlePingComplete = () => {
    setIsPinging(false);
  };

  const handleRunDiagnostic = (cmd: DiagnosticCommandType) => {
    if (!terminal?.ip) return;
    setIsPinging(false);
    stopDiagnosticCommand().catch(() => {});

    let argsText = `${cmd} ${terminal.ip}`;
    let options: any = undefined;

    if (cmd === "nbtstat") {
      argsText = `nbtstat -A ${terminal.ip}`;
    } else if (cmd === "tracert") {
      argsText = `tracert -d -h 6 ${terminal.ip}`;
      options = { maxHops: 6 };
    } else if (cmd === "arp") {
      argsText = `arp -a ${terminal.ip}`;
    }

    setActiveDiagnostic({
      id: `diag-${Date.now()}`,
      command: cmd,
      target: terminal.ip,
      argsText,
      timestamp: new Date().toLocaleTimeString(),
      options,
    });
  };

  const handleRefreshUptime = async () => {
    if (!selectedPc || isRefreshingUptime) return;
    setIsRefreshingUptime(true);
    try {
      const res = await searchTerminalUnified(selectedPc);
      if (res.data) {
        setTerminal(res.data);
        toast.success("Tiempo de actividad actualizado", {
          description: `Uptime: ${res.data.uptimeText}`,
        });
      }
    } catch {
      toast.error("Error al actualizar uptime");
    } finally {
      setIsRefreshingUptime(false);
    }
  };

  const handleTogglePing = () => {
    if (isPinging) {
      void stopPing();
      setIsPinging(false);
      return;
    }
    handleStartPing("standard", terminal?.ip, undefined);
  };

  const handleLaunchPingInfinite = () => {
    if (
      isPinging &&
      (!pingTarget || pingTarget === terminal?.ip) &&
      pingMode === "infinite"
    ) {
      void stopPing();
      setIsPinging(false);
      return;
    }
    handleStartPing("infinite", terminal?.ip);
  };

  // Global Keyboard Shortcuts (F2 Smart Remote, F3 Ping, F4 MSRA)
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        handleLaunchSmartRemote();
      } else if (e.key === "F3") {
        e.preventDefault();
        handleLaunchMsra();
      } else if (e.key === "F4") {
        e.preventDefault();
        handleTogglePing();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        setAppTextScale((prev) => {
          const next = getNextTextScale(prev);
          saveDefaultTextScale(next);
          applyTextScale(next);
          void saveUiPreferences({ textScale: next });
          toast.info(`Escala de texto: ${next}%`);
          return next;
        });
      } else if ((e.ctrlKey || e.metaKey) && e.key === "-") {
        e.preventDefault();
        setAppTextScale((prev) => {
          const next = getPrevTextScale(prev);
          saveDefaultTextScale(next);
          applyTextScale(next);
          void saveUiPreferences({ textScale: next });
          toast.info(`Escala de texto: ${next}%`);
          return next;
        });
      } else if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        setAppTextScale(() => {
          const next = "100";
          saveDefaultTextScale(next);
          applyTextScale(next);
          void saveUiPreferences({ textScale: next });
          toast.info("Escala restablecida: 100%");
          return next;
        });
      }
    };
    window.addEventListener("keydown", handleGlobalShortcuts);
    return () => window.removeEventListener("keydown", handleGlobalShortcuts);
  }, [terminal, isPinging]);

  const handleSelectTerminal = (pc: string): void => {
    if (pc && pc.trim() === selectedPc?.trim() && terminal) {
      return;
    }
    setSelectedPc(pc);
    setSearchNonce((prev) => prev + 1);
    setRemoteProbe(null);
    setIsProbingRemote(false);
    setAccountQuery(null);
    setIsAccountChooserOpen(false);
  };

  const handleAddAlert = (alert: {
    title: string;
    description: string;
    operator: string;
  }): void => {
    if (!terminal) return;
    try {
      const created = addAlertToTerminal(terminal.pc, alert);
      setTerminal((prev) =>
        prev ? { ...prev, alerts: [created, ...prev.alerts] } : null,
      );
    } catch {
      const newAlert = {
        id: `alt-${Date.now()}`,
        ...alert,
        date: new Date().toLocaleString("es-AR"),
        active: true,
      };
      setTerminal((prev) =>
        prev ? { ...prev, alerts: [newAlert, ...prev.alerts] } : null,
      );
    }
  };

  const handleCloseAlert = (alertId: string, resolution: string): void => {
    if (!terminal) return;
    closeAlertOnTerminal(terminal.pc, alertId, resolution);
    setTerminal((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        alerts: prev.alerts.map((a) =>
          a.id === alertId
            ? {
                ...a,
                active: false,
                resolutionText: resolution,
                resolutionDate: new Date().toLocaleString("es-AR"),
              }
            : a,
        ),
      };
    });
  };

  const handleRequestReset = (reason: string): void => {
    toast.success(RESET_QUEUE_MESSAGE, { description: reason });
  };

  const runNetUser = (user: string): void => {
    const cleanUser = user.trim();
    if (!isValidUsername(cleanUser)) return;
    setIsPinging(false);
    stopDiagnosticCommand().catch(() => {});
    setActiveDiagnostic({
      id: `diag-${Date.now()}`,
      command: "netuser",
      target: cleanUser,
      argsText: `net user ${cleanUser} /domain`,
      timestamp: new Date().toLocaleTimeString(),
    });
  };

  const handleQueryAccount = (): void => {
    if (accountUsers.length === 1) {
      runNetUser(accountUsers[0]);
    } else if (accountUsers.length > 1) {
      setIsAccountChooserOpen(true);
    }
  };

  const handleOpenAccount = (user: string): void => {
    const cleanUser = user.trim();
    if (!isValidUsername(cleanUser)) return;
    setSelectedPc(cleanUser);
    setSearchNonce((prev) => prev + 1);
    setNotFoundTerm(null);
    setAccountQuery(null);
  };

  const handleStopAccount = (): void => {
    stopDiagnosticCommand().catch(() => {});
    setActiveDiagnostic(null);
  };

  const handleLaunchSmartRemote = async (
    targetOverride?: string,
  ): Promise<void> => {
    // Prefer IP if valid IPv4, fallback to pc
    const ipv4Regex = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/;
    const preferredTarget = (terminal?.ip && ipv4Regex.test(terminal.ip.trim()))
      ? terminal.ip.trim()
      : (terminal?.ip || terminal?.pc);
    const target = targetOverride || preferredTarget;
    if (!target) return;

    const isLinuxTerminal = Boolean(
      terminal?.os?.toLowerCase().includes("linux") ||
      terminal?.os?.toLowerCase().includes("relevada")
    );

    const res = await launchSmartRemoteClient(target, {
      isLinux: isLinuxTerminal,
      os: terminal?.os,
    });
    if (res.probe) {
      setRemoteProbe(res.probe);
    }

    if (res.success) {
      if (res.methodUsed === "vnc") {
        toast.success(
          res.message ||
            `VNC Viewer iniciado correctamente hacia ${target}${res.portUsed ? `:${res.portUsed}` : ""}`,
        );
      } else if (res.methodUsed === "msra") {
        toast.info(
          res.message ||
            `VNC cerrado. Asistencia Remota (MSRA) iniciada para ${target}`,
        );
      } else {
        toast.success(res.message || `Conexión remota exitosa hacia ${target}`);
      }
    } else {
      toast.error(res.message || `Sin acceso remoto directo a ${target}`);
    }
  };

  const handleLaunchVnc = async (targetOverride?: string): Promise<void> => {
    const ipv4Regex = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/;
    const preferredTarget = (terminal?.ip && ipv4Regex.test(terminal.ip.trim()))
      ? terminal.ip.trim()
      : (terminal?.ip || terminal?.pc);
    const target = targetOverride || preferredTarget;
    if (!target) return;

    const res = await launchVncClient(target);

    if (res.vncClosed) {
      toast.error(
        res.message || `Puertos VNC (5901/5900) cerrados en ${target}.`,
        {
          description: res.msraAvailable
            ? "Asistencia Remota (MSRA) está disponible como alternativa."
            : undefined,
          action: res.msraAvailable
            ? {
                label: "Conectar por MSRA",
                onClick: () => handleLaunchMsra(target),
              }
            : undefined,
        },
      );
    } else if (res.success) {
      toast.success(
        res.message ||
          `VNC Viewer iniciado correctamente hacia ${target}${res.portUsed ? `:${res.portUsed}` : ""}`,
      );
    } else {
      toast.error(
        res.message || `Error al intentar conectar por VNC a ${target}`,
      );
    }
  };

  const handleLaunchMsra = async (targetOverride?: string): Promise<void> => {
    const target = targetOverride || terminal?.ip || terminal?.pc;
    if (!target) return;

    const res = await launchMsraClient(target);
    if (res.success) {
      toast.success(res.message || `Asistencia Remota iniciada para ${target}`);
    } else {
      toast.error(
        res.message || `Error al iniciar Asistencia Remota para ${target}`,
      );
    }
  };

  const isAccountView = !terminal && Boolean(accountQuery);
  const isVpnLimited = gate.status === "LIMITED";
  const showVpnBanner = isVpnLimited && !isVpnBannerDismissed;
  const showTopbarVpnIndicator = isVpnLimited && isVpnBannerDismissed;

  if (gate.status === "CHECKING") {
    return (
      <ThemeProvider>
        <div
          data-testid="gate-checking-state"
          className="flex min-h-screen w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
        >
          <Spinner aria-hidden="true" className="size-7 text-link" />
          <p className="text-sm font-medium text-foreground">
            Verificando acceso a la red corporativa...
          </p>
        </div>
        <Toaster />
      </ThemeProvider>
    );
  }

  if (gate.status !== "READY" && gate.status !== "LIMITED") {
    return (
      <ThemeProvider>
        <BlockedScreen gate={gate} onRetry={handleRetryGate} isRetrying={isRetryingGate} />
        <Toaster />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <div className="h-screen w-screen overflow-hidden bg-background text-foreground flex flex-col font-sans antialiased">
        <Topbar
          onSelectTerminal={handleSelectTerminal}
          onSelectAccount={handleOpenAccount}
          onDirectVnc={handleLaunchVnc}
          onOpenSettings={() => setIsSettingsOpen(true)}
          isVpnLimited={isVpnLimited}
          showVpnIndicator={showTopbarVpnIndicator}
          onShowVpnBanner={() => setIsVpnBannerDismissed(false)}
        />

        {showVpnBanner && (
          <VpnModeBanner
            onRetry={handleRetryGate}
            isRetrying={isRetryingGate}
            onDismiss={() => setIsVpnBannerDismissed(true)}
          />
        )}

        {/* Barra de Comandos Fija (siempre debajo del header, sin contenido pasando por debajo) */}
        {terminal && (
          <section
            data-testid="quick-actions-section"
            className={cn(
              "shrink-0 px-3.5 pb-2 border-b border-border bg-card/40",
              showVpnBanner ? "pt-2" : "pt-0",
            )}
          >
            <QuickActionsBar
              terminal={terminal}
              isPinging={isPinging}
              pingMode={pingMode}
              pingTarget={pingTarget}
              pingLinePrefix={pingLinePrefix}
              isVpnLimited={isVpnLimited}
              remoteProbe={remoteProbe}
              isProbingRemote={isProbingRemote}
              onLaunchSmartRemote={() => handleLaunchSmartRemote()}
              onReProbeRemote={() =>
                terminal.ip && handleProbeRemote(terminal.ip)
              }
              onLaunchVnc={() => handleLaunchVnc()}
              onLaunchMsra={() => handleLaunchMsra()}
              onTogglePing={handleTogglePing}
              onLaunchPingInfinite={handleLaunchPingInfinite}
              onRunDiagnostic={handleRunDiagnostic}
              onLaunchSitePing={handleLaunchSitePing}
              onOpenSubnetScanner={() => setIsSubnetDrawerOpen(true)}
              onRefreshUptime={handleRefreshUptime}
              isRefreshingUptime={isRefreshingUptime}
            />
          </section>
        )}

        {/* Layout Unificado: El desplazamiento / scroll vertical es exclusivo sobre este contenedor <main> */}
        <ContextMenu>
          {/* El trigger de Radix trae select-none; el operador necesita seleccionar/copiar texto del contenido. */}
          <ContextMenuTrigger asChild className="select-text">
            <main
              ref={mainRef}
              aria-busy={isLoading}
              className={
                isAccountView
                  ? "flex-1 min-h-0 p-3.5 overflow-hidden flex flex-col"
                  : cn(
                      "flex-1 p-3.5 overflow-y-auto space-y-4",
                      !terminal || isLoading ? "flex flex-col" : "block",
                    )
              }
            >
          {/* Live region persistente: los lectores de pantalla solo anuncian cambios
              si el nodo ya existe antes de que aparezca el texto. */}
          <span role="status" aria-live="polite" className="sr-only">
            {isLoading ? "Consultando..." : ""}
          </span>
          {isLoading ? (
            <div
              data-testid="loading-state"
              className="flex-1 w-full min-h-80 flex flex-col items-center justify-center text-center p-6 space-y-3"
            >
              <Spinner aria-hidden="true" className="size-7 text-link" />
              <p className="text-xs text-muted-foreground font-mono">
                Consultando...
              </p>
            </div>
          ) : !terminal && accountQuery ? (
            <div className="flex-1 min-h-0 flex flex-col">
              <LivePingConsole
                mode="account"
                fill
                targetLabel={accountQuery}
                ip=""
                isPinging={false}
                activeCommand={activeDiagnostic}
                onTogglePing={() => {}}
                onStopCommand={handleStopAccount}
                onDiagnosticComplete={() => setActiveDiagnostic(null)}
                onRerun={() => {
                  if (accountQuery) runNetUser(accountQuery);
                }}
              />
            </div>
          ) : notFoundTerm ? (
            <Empty className="flex-1 min-h-80 border border-dashed">
              <EmptyHeader className="max-w-md">
                <EmptyMedia variant="icon">
                  <SearchX aria-hidden="true" className="text-warning/80" />
                </EmptyMedia>
                <EmptyTitle role="heading" aria-level={2} className="text-sm font-medium">
                  No se encontró la terminal &ldquo;
                  <span className="font-mono font-bold text-foreground">
                    {notFoundTerm}
                  </span>
                  &rdquo;
                </EmptyTitle>
                <EmptyDescription className="text-xs/relaxed text-muted-foreground">
                  No existe un registro técnico para este equipo o dirección IP
                  en la base corporativa. Si se trata de una terminal Linux o
                  transaccional, podés consultarla directamente por su dirección
                  IP.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="flex flex-row flex-wrap items-center justify-center gap-2 max-w-none">
                <Button
                  variant="outline"
                  size="xs"
                  onClick={handleClearSearch}
                  aria-label="Limpiar búsqueda"
                  className="text-xs font-sans gap-1.5 h-7 px-3 border-border bg-background/50 hover:bg-muted cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Limpiar búsqueda</span>
                </Button>
                {isValidUsername(notFoundTerm) && !isVpnLimited && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      updateRecentSearchKind(notFoundTerm, "account");
                      const term = notFoundTerm;
                      setNotFoundTerm(null);
                      setAccountQuery(term);
                      runNetUser(term);
                    }}
                    aria-label={`Consultar «${notFoundTerm}» como cuenta AD`}
                    className="text-xs font-sans gap-1.5 h-7 px-3 border-border bg-background/50 hover:bg-muted cursor-pointer"
                  >
                    <UserRound className="h-3 w-3 text-muted-foreground" />
                    <span>Consultar &laquo;{notFoundTerm}&raquo; como cuenta AD</span>
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          ) : !terminal ? (
            <Empty className="flex-1 min-h-80 border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Search aria-hidden="true" className="text-link/70" />
                </EmptyMedia>
                <EmptyTitle role="heading" aria-level={2}>
                  Buscar una terminal para comenzar
                </EmptyTitle>
                <EmptyDescription>
                  Ingresá el Hostname o IP en la barra superior (presioná{" "}
                  <Kbd>Ctrl</Kbd>+<Kbd>F</Kbd>) para consultar el inventario
                  técnico y monitoreo en vivo.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    window.dispatchEvent(
                      new CustomEvent("pcd:app-autofocus-search"),
                    );
                  }}
                >
                  <Search data-icon="inline-start" aria-hidden="true" />
                  Buscar terminal
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <>
              {/* 1° Identidad: hostname, IP, sede y usuario */}
              <TerminalIdentity
                terminal={terminal}
                onQueryAccount={handleQueryAccount}
                isVpnLimited={isVpnLimited}
              />

              {/* 2° Consola interna: ping automático y comandos de la quick bar */}
              <LivePingConsole
                ip={pingTarget || terminal.ip}
                isPinging={isPinging}
                pingMode={pingMode}
                linePrefix={pingLinePrefix}
                activeCommand={activeDiagnostic}
                openSignal={consoleOpenSignal}
                onTogglePing={handleTogglePing}
                onPingComplete={handlePingComplete}
                onStopCommand={() => {
                  setActiveDiagnostic(null);
                  stopDiagnosticCommand().catch(() => {});
                }}
                onDiagnosticComplete={() => setActiveDiagnostic(null)}
              />

              {/* 3° Datos restantes del equipo en grilla */}
              <TerminalDetailsGrid terminal={terminal} />

              {/* 4° Alertas y reseteos unificados, ordenados por fecha */}
              {isAdmin && !isVpnLimited && (
                <ActivityPanel
                  terminal={terminal}
                  onAddAlert={handleAddAlert}
                  onCloseAlert={handleCloseAlert}
                  onRequestReset={handleRequestReset}
                />
              )}
            </>
          )}
            </main>
          </ContextMenuTrigger>

          <OperatorContextMenu
            terminal={terminal}
            isPinging={isPinging}
            isVpnLimited={isVpnLimited}
            onLaunchVnc={() => handleLaunchVnc()}
            onTogglePing={handleTogglePing}
            onLaunchMsra={() => handleLaunchMsra()}
            onOpenPortalMda={() => openExternalUrl(PORTAL_MDA_URL)}
            onQueryAccount={handleQueryAccount}
          />
        </ContextMenu>

        {/* Panel Deslizable de Escaneo Asíncrono de Subred */}
        {terminal && isSubnetDrawerOpen && (
          <React.Suspense fallback={null}>
            <SubnetScannerDrawer
              isOpen={isSubnetDrawerOpen}
              onClose={() => setIsSubnetDrawerOpen(false)}
              targetIp={terminal.ip}
              onSelectTerminal={(pc) => {
                handleSelectTerminal(pc);
                setIsSubnetDrawerOpen(false);
              }}
              onLaunchRemote={(target) => {
                handleLaunchSmartRemote(target);
              }}
              onLaunchVnc={(target) => {
                handleLaunchSmartRemote(target);
              }}
            />
          </React.Suspense>
        )}

        {/* Modal de Ajustes y Actualizaciones */}
        {isSettingsOpen && (
          <React.Suspense fallback={null}>
            <SettingsModal
              isOpen={isSettingsOpen}
              onClose={() => setIsSettingsOpen(false)}
              currentVersion={APP_VERSION}
              isVpnLimited={isVpnLimited}
              onRetryGate={handleRetryGate}
            />
          </React.Suspense>
        )}

        <NetUserChooserDialog
          open={isAccountChooserOpen}
          users={accountUsers}
          initialUser={accountUsers[0]}
          onOpenChange={setIsAccountChooserOpen}
          onSubmit={(user) => {
            setIsAccountChooserOpen(false);
            runNetUser(user);
          }}
        />

        {/* Notificaciones animadas Sonner Toaster oficiales de Shadcn */}
        <Toaster />
      </div>
    </ThemeProvider>
  );
}
