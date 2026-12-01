import { Page } from '@playwright/test';
import path from 'path';
import { MOCK_TERMINALS, MOCK_GATE_STATUS, MOCK_SUBNET_HOSTS } from '../fixtures/mockData';
import type { GateStatus } from '../../src/services/electronClient';

export interface HarnessOptions {
  activeTerminalQuery?: string;
  gateStatus?: GateStatus;
  retryGateStatus?: GateStatus;
}

/**
 * Inyecta el contrato electronAPI completo dentro del contexto del DOM de la página
 * antes de que React y los scripts de dist se inicialicen.
 */
export async function setupElectronMock(page: Page, options: HarnessOptions = {}): Promise<{
  invokedIpcCalls: { channel: string; args: any[] }[];
}> {
  const calls: { channel: string; args: any[] }[] = [];

  await page.exposeFunction('__recordIpcCall', (channel: string, args: any[]) => {
    calls.push({ channel, args });
  });

  await page.addInitScript((mockData: { terminals: typeof MOCK_TERMINALS; gate: GateStatus; retryGate?: GateStatus; hosts: typeof MOCK_SUBNET_HOSTS }) => {
    const listeners: Record<string, Function[]> = {};
    let currentGate = mockData.gate;

    (window as any).monitorAPI = {
      getContext: async () => ({
        target: '192.0.2.101',
        label: 'PC-DEMO-001',
        pinned: false,
      }),
      startPing: () => {
        (window as any).__recordIpcCall('startPing', []);
        if (listeners['ping-data']) {
          setTimeout(() => {
            listeners['ping-data']?.forEach((cb) => cb('Respuesta desde 192.0.2.101: bytes=32 tiempo=15ms TTL=126'));
          }, 50);
        }
      },
      stopPing: async () => {
        (window as any).__recordIpcCall('stopPing', []);
        return true;
      },
      onPingData: (cb: (text: string) => void) => {
        if (!listeners['ping-data']) listeners['ping-data'] = [];
        listeners['ping-data'].push(cb);
        return () => {};
      },
      onPingEnd: (cb: (code: number | null) => void) => {
        if (!listeners['ping-end']) listeners['ping-end'] = [];
        listeners['ping-end'].push(cb);
        return () => {};
      },
      setPinned: async (pinned: boolean) => {
        (window as any).__recordIpcCall('setPinned', [pinned]);
        return true;
      },
      close: async () => {
        (window as any).__recordIpcCall('close', []);
        return true;
      },
      copyText: async (text: string) => {
        (window as any).__recordIpcCall('copyText', [text]);
        return true;
      },
      connectRemote: async () => {
        (window as any).__recordIpcCall('connectRemote', []);
        return { success: true, methodUsed: 'vnc' };
      },
    };

    (window as any).electronAPI = {
      ping: (target: string, continuous: boolean) => {
        (window as any).__recordIpcCall('ping', [target, continuous]);
        if (listeners['ping-data']) {
          setTimeout(() => {
            listeners['ping-data']?.forEach((cb) => cb(`Haciendo ping a ${target} con 32 bytes de datos:`));
            listeners['ping-data']?.forEach((cb) => cb(`Respuesta desde ${target}: bytes=32 tiempo=14ms TTL=126`));
            listeners['ping-data']?.forEach((cb) => cb(`Respuesta desde ${target}: bytes=32 tiempo=12ms TTL=126`));
          }, 50);
        }
      },
      stopPing: () => {
        (window as any).__recordIpcCall('stopPing', []);
        if (listeners['ping-data']) {
          listeners['ping-data']?.forEach((cb) => cb('Ping detenido por el usuario.'));
        }
      },
      onPingEnd: (cb: (code: number) => void) => {
        if (!listeners['ping-end']) listeners['ping-end'] = [];
        listeners['ping-end'].push(cb);
      },
      startCommand: (payload: any) => {
        (window as any).__recordIpcCall('startCommand', [payload]);
      },
      stopCommand: () => {
        (window as any).__recordIpcCall('stopCommand', []);
      },
      onCommandData: (cb: (text: string) => void) => {
        if (!listeners['cmd-data']) listeners['cmd-data'] = [];
        listeners['cmd-data'].push(cb);
      },
      onCommandEnd: (cb: (code: number) => void) => {
        if (!listeners['cmd-end']) listeners['cmd-end'] = [];
        listeners['cmd-end'].push(cb);
      },
      searchTerminal: async (query: string) => {
        (window as any).__recordIpcCall('searchTerminal', [query]);
        const clean = query.trim().toUpperCase();
        const found = mockData.terminals.find(
          (t) => t.pc.toUpperCase() === clean || t.ip === clean || t.pc.includes(clean)
        );
        if (found) {
          return { source: 'sql', data: found };
        }
        return { source: 'mock', data: null };
      },
      getGateStatus: async () => {
        (window as any).__recordIpcCall('getGateStatus', []);
        return currentGate;
      },
      getSecurityStatus: async () => {
        (window as any).__recordIpcCall('getSecurityStatus', []);
        return currentGate;
      },
      retrySecurity: async () => {
        (window as any).__recordIpcCall('retrySecurity', []);
        if (mockData.retryGate) {
          currentGate = mockData.retryGate;
        }
        return currentGate;
      },
      probeRemote: async (target: string) => {
        (window as any).__recordIpcCall('probeRemote', [target]);
        return {
          host: target,
          vncPort: currentGate.status === 'LIMITED' ? null : 5901,
          port5901Open: currentGate.status !== 'LIMITED',
          port5900Open: false,
          msraAvailable: true,
          recommendedMethod: currentGate.status === 'LIMITED' ? 'msra' : 'vnc',
        };
      },
      startSubnetScan: (subnet: string) => {
        (window as any).__recordIpcCall('startSubnetScan', [subnet]);
        if (listeners['subnet-progress']) {
          listeners['subnet-progress'].forEach((cb) => cb({ scanned: 10, total: 254 }));
        }
        if (listeners['subnet-host-found']) {
          mockData.hosts.forEach((h, index) => {
            setTimeout(() => {
              listeners['subnet-host-found']?.forEach((cb) => cb(h));
            }, (index + 1) * 40);
          });
        }
        setTimeout(() => {
          if (listeners['subnet-progress']) {
            listeners['subnet-progress'].forEach((cb) => cb({ scanned: 254, total: 254 }));
          }
        }, 200);
      },
      cancelSubnetScan: () => {
        (window as any).__recordIpcCall('cancelSubnetScan', []);
      },
      minimizeWindow: () => {
        (window as any).__recordIpcCall('minimizeWindow', []);
      },
      maximizeWindow: () => {
        (window as any).__recordIpcCall('maximizeWindow', []);
      },
      closeWindow: () => {
        (window as any).__recordIpcCall('closeWindow', []);
      },
      hideToTray: () => {
        (window as any).__recordIpcCall('hideToTray', []);
      },
      quitApp: () => {
        (window as any).__recordIpcCall('quitApp', []);
      },
      onPingData: (cb: (data: string) => void) => {
        if (!listeners['ping-data']) listeners['ping-data'] = [];
        listeners['ping-data'].push(cb);
      },
      onCmdData: (cb: (data: string) => void) => {
        if (!listeners['cmd-data']) listeners['cmd-data'] = [];
        listeners['cmd-data'].push(cb);
      },
      onSubnetHostFound: (cb: (host: any) => void) => {
        if (!listeners['subnet-host-found']) listeners['subnet-host-found'] = [];
        listeners['subnet-host-found'].push(cb);
        return () => {};
      },
      onSubnetProgress: (cb: (prog: any) => void) => {
        if (!listeners['subnet-progress']) listeners['subnet-progress'] = [];
        listeners['subnet-progress'].push(cb);
        return () => {};
      },
      onSubnetDone: (cb: (summary: any) => void) => {
        if (!listeners['subnet-done']) listeners['subnet-done'] = [];
        listeners['subnet-done'].push(cb);
        return () => {};
      },
      abortSubnetScan: () => {
        (window as any).__recordIpcCall('abortSubnetScan', []);
      },
      // Monitor window API
      getMonitorContext: async () => ({
        target: '192.0.2.101',
        label: 'PC-DEMO-001',
      }),
      startPing: () => {
        (window as any).__recordIpcCall('startPing', []);
        if (listeners['ping-data']) {
          listeners['ping-data'].forEach((cb) => cb('Respuesta desde 192.0.2.101: bytes=32 tiempo=15ms TTL=126'));
        }
      },
      toggleAlwaysOnTop: async () => {
        (window as any).__recordIpcCall('toggleAlwaysOnTop', []);
        return true;
      },
      copyText: async (text: string) => {
        (window as any).__recordIpcCall('copyText', [text]);
        return true;
      },
      close: async () => {
        (window as any).__recordIpcCall('close', []);
      },
      onContextMenuAction: (cb: (action: string) => void) => {
        if (!listeners['context-menu-action']) listeners['context-menu-action'] = [];
        listeners['context-menu-action'].push(cb);
      },
      removeAllListeners: (channel?: string) => {
        if (channel && listeners[channel]) {
          delete listeners[channel];
        } else {
          Object.keys(listeners).forEach((k) => delete listeners[k]);
        }
      },
    };
  }, {
    terminals: MOCK_TERMINALS,
    gate: options.gateStatus || MOCK_GATE_STATUS,
    retryGate: options.retryGateStatus,
    hosts: MOCK_SUBNET_HOSTS,
  });

  return { invokedIpcCalls: calls };
}

/**
 * Carga el index.html principal compilado de Vite
 */
export async function navigateToMainWindow(page: Page): Promise<void> {
  const distPath = path.resolve(__dirname, '../../dist/index.html').replace(/\\/g, '/');
  await page.goto(`file:///${distPath}`);
  await page.waitForLoadState('domcontentloaded');
}

/**
 * Carga la ventana secundaria monitor.html compilada de Vite
 */
export async function navigateToMonitorWindow(page: Page): Promise<void> {
  const distPath = path.resolve(__dirname, '../../dist/monitor.html').replace(/\\/g, '/');
  await page.goto(`file:///${distPath}`);
  await page.waitForLoadState('domcontentloaded');
}
