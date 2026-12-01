import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import React from "react";
import App from "../App";
import { QuickActionsBar } from "../components/QuickActionsBar";
import { SettingsModal } from "../components/SettingsModal";
import * as electronClient from "../services/electronClient";
import type { TerminalData } from "../types/terminal";

const MOCK_TERM: TerminalData = {
  pc: "PC-VPN-001",
  ip: "192.0.2.101",
  mac: "Relevamiento en red",
  os: "Estación de Red Activa",
  servicePack: "-",
  cpuModel: "En línea en red corporativa",
  ram: "-",
  antivirusVersion: "-",
  ieVersion: "-",
  userNt: "CORREO\\operador.demo",
  architecture: "-",
  surveyDate: "30/11/2026",
  uptimeText: "Activa en red",
  location: "Red Corporativa",
  costCenter: "-",
  alerts: [],
  resetHistory: [],
};

describe("VpnLimitedMode & CHECKING startup", () => {
  const originalElectronApi = (window as any).electronAPI;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    (window as any).electronAPI = originalElectronApi;
  });

  it("arranca en CHECKING sin mostrar la interfaz principal antes de resolver el gate", async () => {
    let resolveGate!: (val: any) => void;
    const gatePromise = new Promise((resolve) => {
      resolveGate = resolve;
    });

    (window as any).electronAPI = {
      getSecurityStatus: vi.fn().mockReturnValue(gatePromise),
      retrySecurity: vi.fn(),
      isAdmin: vi.fn().mockResolvedValue(false),
      getUiPreferences: vi.fn().mockResolvedValue(null),
      onAutofocusSearch: vi.fn().mockReturnValue(() => {}),
      onMonitorNotice: vi.fn().mockReturnValue(() => {}),
      onMonitorRemoteResult: vi.fn().mockReturnValue(() => {}),
      setMonitorTarget: vi.fn(),
    };

    render(<App />);

    expect(screen.getByTestId("gate-checking-state")).toBeInTheDocument();
    expect(screen.queryByText(/Buscar una terminal para comenzar/i)).not.toBeInTheDocument();

    resolveGate({
      status: "READY",
      code: "AUTHORIZED",
      message: "OK",
      source: "unc",
      configPath: "",
    });

    await waitFor(() => {
      expect(screen.getByText(/Buscar una terminal para comenzar/i)).toBeInTheDocument();
    });
    expect(screen.queryByTestId("vpn-mode-banner")).not.toBeInTheDocument();
  });

  it("muestra banner de Modo VPN limitado y permite reintentar hacia READY en caliente", async () => {
    const retryMock = vi.fn().mockResolvedValue({
      status: "READY",
      code: "AUTHORIZED",
      message: "OK",
      source: "unc",
      configPath: "",
    });

    (window as any).electronAPI = {
      getSecurityStatus: vi.fn().mockResolvedValue({
        status: "LIMITED",
        code: "VPN_LIMITED",
        message: "Modo VPN limitado",
        source: "unc",
        configPath: "",
      }),
      retrySecurity: retryMock,
      isAdmin: vi.fn().mockResolvedValue(false),
      getUiPreferences: vi.fn().mockResolvedValue(null),
      onAutofocusSearch: vi.fn().mockReturnValue(() => {}),
      onMonitorNotice: vi.fn().mockReturnValue(() => {}),
      onMonitorRemoteResult: vi.fn().mockReturnValue(() => {}),
      setMonitorTarget: vi.fn(),
    };

    render(<App />);

    const banner = await screen.findByTestId("vpn-mode-banner");
    expect(banner).toHaveTextContent(/Modo VPN limitado/i);
    expect(banner).toHaveTextContent(/SQL, VNC, NetBIOS/i);

    const retryBtn = screen.getByRole("button", { name: /Reintentar acceso completo/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(retryMock).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId("vpn-mode-banner")).not.toBeInTheDocument();
    });
  });

  it("en QuickActionsBar con isVpnLimited deshabilita VNC, nbtstat y Refrescar Uptime, manteniendo Ping, tracert y Escáner", () => {
    render(
      <QuickActionsBar
        terminal={MOCK_TERM}
        isPinging={false}
        isVpnLimited={true}
        remoteProbe={{
          host: "192.0.2.101",
          vncPort: null,
          port5901Open: false,
          port5900Open: false,
          msraAvailable: true,
          recommendedMethod: "msra",
        }}
        onLaunchVnc={vi.fn()}
        onLaunchMsra={vi.fn()}
        onTogglePing={vi.fn()}
        onRunDiagnostic={vi.fn()}
        onOpenSubnetScanner={vi.fn()}
        onRefreshUptime={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Iniciar Ping" })).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Conexión Remota Inteligente" }),
    ).toHaveTextContent(/Conectar MSRA/i);

    fireEvent.click(screen.getByRole("button", { name: "Opciones de conexión remota" }));
    expect(screen.getByRole("button", { name: "Conectar por VNC Viewer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Iniciar Asistencia MSRA" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Más acciones" }));
    expect(screen.getByRole("button", { name: "Ejecutar Nbtstat" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Refrescar Uptime" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ejecutar Tracert" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Escanear Subred" })).toBeEnabled();
  });

  it("en SettingsModal refleja Modo VPN limitado y permite reintentar Gate completo", async () => {
    vi.spyOn(electronClient, "checkBackendStatus").mockResolvedValue({
      connected: false,
      mode: "mock",
    });
    const onRetryGate = vi.fn().mockResolvedValue(undefined);

    render(
      <SettingsModal
        isOpen
        onClose={vi.fn()}
        isVpnLimited={true}
        onRetryGate={onRetryGate}
      />,
    );

    expect(await screen.findByText("Modo VPN limitado")).toBeInTheDocument();
    const retryBtn = screen.getByRole("button", { name: /reintentar conexión/i });
    fireEvent.click(retryBtn);
    await waitFor(() => expect(onRetryGate).toHaveBeenCalledTimes(1));
  });

  it("deshabilita Consultar cuenta AD en TerminalIdentity cuando isVpnLimited=true", async () => {
    (window as any).electronAPI = {
      getSecurityStatus: vi.fn().mockResolvedValue({
        status: "LIMITED",
        code: "VPN_LIMITED",
        message: "Modo VPN limitado",
        source: "unc",
        configPath: "",
      }),
      retrySecurity: vi.fn(),
      isAdmin: vi.fn().mockResolvedValue(false),
      getUiPreferences: vi.fn().mockResolvedValue(null),
      onAutofocusSearch: vi.fn().mockReturnValue(() => {}),
      onMonitorNotice: vi.fn().mockReturnValue(() => {}),
      onMonitorRemoteResult: vi.fn().mockReturnValue(() => {}),
      setMonitorTarget: vi.fn(),
      searchTerminal: vi.fn().mockResolvedValue({
        source: "network",
        data: MOCK_TERM,
      }),
      probeRemote: vi.fn().mockResolvedValue({
        host: "192.0.2.101",
        vncPort: null,
        port5901Open: false,
        port5900Open: false,
        msraAvailable: true,
        recommendedMethod: "msra",
      }),
      startPing: vi.fn(),
      stopPing: vi.fn().mockResolvedValue(true),
      onPingData: vi.fn().mockReturnValue(() => {}),
      onPingEnd: vi.fn().mockReturnValue(() => {}),
    };

    render(<App />);
    await screen.findByTestId("vpn-mode-banner");

    const input = screen.getByRole("combobox", { name: /Buscar terminal, IP o usuario/i });
    fireEvent.change(input, { target: { value: "192.0.2.101" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await screen.findByTestId("terminal-identity");
    expect(screen.getByRole("button", { name: "Consultar cuenta AD" })).toBeDisabled();
  });

  it("separa visualmente QuickActionsBar cuando el banner VPN está visible y permite ocultarlo mostrando un ícono sutil en Topbar", async () => {
    (window as any).electronAPI = {
      getSecurityStatus: vi.fn().mockResolvedValue({
        status: "LIMITED",
        code: "VPN_LIMITED",
        message: "Modo VPN limitado",
        source: "unc",
        configPath: "",
      }),
      retrySecurity: vi.fn(),
      isAdmin: vi.fn().mockResolvedValue(false),
      getUiPreferences: vi.fn().mockResolvedValue(null),
      onAutofocusSearch: vi.fn().mockReturnValue(() => {}),
      onMonitorNotice: vi.fn().mockReturnValue(() => {}),
      onMonitorRemoteResult: vi.fn().mockReturnValue(() => {}),
      setMonitorTarget: vi.fn(),
      searchTerminal: vi.fn().mockResolvedValue({
        source: "network",
        data: MOCK_TERM,
      }),
      probeRemote: vi.fn().mockResolvedValue({
        host: "192.0.2.101",
        vncPort: null,
        port5901Open: false,
        port5900Open: false,
        msraAvailable: true,
        recommendedMethod: "msra",
      }),
      startPing: vi.fn(),
      stopPing: vi.fn().mockResolvedValue(true),
      onPingData: vi.fn().mockReturnValue(() => {}),
      onPingEnd: vi.fn().mockReturnValue(() => {}),
    };

    render(<App />);

    const banner = await screen.findByTestId("vpn-mode-banner");
    expect(screen.queryByTestId("topbar-vpn-indicator")).not.toBeInTheDocument();

    const input = screen.getByRole("combobox", { name: /Buscar terminal, IP o usuario/i });
    fireEvent.change(input, { target: { value: "192.0.2.101" } });
    fireEvent.keyDown(input, { key: "Enter" });

    const quickSection = await screen.findByTestId("quick-actions-section");
    expect(quickSection.className).toContain("pt-2");

    const hideBtn = screen.getByRole("button", { name: /Ocultar aviso de modo VPN/i });
    fireEvent.click(hideBtn);

    expect(screen.queryByTestId("vpn-mode-banner")).not.toBeInTheDocument();
    expect(quickSection.className).toContain("pt-0");

    const topbarIndicator = screen.getByTestId("topbar-vpn-indicator");
    expect(topbarIndicator).toBeInTheDocument();
    expect(topbarIndicator).toHaveAttribute(
      "title",
      expect.stringMatching(/modo vpn.*l[ií]mites|limitado/i),
    );

    fireEvent.click(topbarIndicator);
    expect(await screen.findByTestId("vpn-mode-banner")).toBeInTheDocument();
    expect(screen.queryByTestId("topbar-vpn-indicator")).not.toBeInTheDocument();
  });
});
