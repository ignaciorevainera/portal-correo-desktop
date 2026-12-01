import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import React from "react";
import App from "../App";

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
  });
});
