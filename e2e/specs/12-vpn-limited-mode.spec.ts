import { test, expect, chromium, Browser, Page } from '@playwright/test';
import { MainWindowPOM } from '../pom/MainWindowPOM';
import { setupElectronMock, navigateToMainWindow } from '../fixtures/testHelper';
import { MOCK_TERMINALS } from '../fixtures/mockData';

let browser: Browser;
let page: Page;
let mainWindow: MainWindowPOM;

test.beforeAll(async () => {
  browser = await chromium.launch({
    headless: true,
    args: ['--allow-file-access-from-files', '--disable-web-security'],
  });
});

test.afterAll(async () => {
  await browser.close();
});

test.describe('E2E Suite 12: Modo VPN limitado y verificación de Gate', () => {
  test.beforeEach(async () => {
    page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await setupElectronMock(page, {
      gateStatus: {
        status: 'LIMITED',
        code: 'VPN_LIMITED',
        message: 'Red corporativa alcanzada por VPN sin acceso al share SMB',
        source: 'unc',
        configPath: 'memory://e2e-vpn',
        environment: {
          detectedDomain: 'WORKGROUP',
          isDomainJoined: false,
          note: 'E2E VPN mock',
        },
      },
      retryGateStatus: {
        status: 'READY',
        code: 'AUTHORIZED',
        message: 'Red corporativa y configuración verificadas',
        source: 'unc',
        configPath: 'memory://e2e-lan',
        environment: {
          detectedDomain: 'CORP.INTERNAL',
          isDomainJoined: true,
          note: 'E2E LAN mock',
        },
      },
    });
    mainWindow = new MainWindowPOM(page);
    await navigateToMainWindow(page);
  });

  test.afterEach(async () => {
    await page.close();
  });

  test('muestra banner VPN, habilita red viva/ping/tracert/escáner, deshabilita VNC/nbtstat/AD y transiciona a READY al reintentar', async () => {
    const banner = page.getByTestId('vpn-mode-banner');
    await expect(banner).toBeVisible({ timeout: 5000 });
    await expect(banner).toContainText(/Modo VPN limitado/i);

    const target = MOCK_TERMINALS[0];
    await mainWindow.searchTerminal(target.pc);
    await mainWindow.expectTerminalLoaded(target.pc, target.ip);

    // Consulta AD deshabilitada en TerminalIdentity
    await expect(page.getByRole('button', { name: 'Consultar cuenta AD' })).toBeDisabled();

    // Ping activo
    await expect(page.getByRole('button', { name: /^(Iniciar Ping|Detener Ping en vivo)$/ })).toBeEnabled();

    // Menú remoto: Forzar VNC deshabilitado, MSRA habilitado
    await page.getByRole('button', { name: 'Opciones de conexión remota' }).click();
    await expect(page.getByRole('button', { name: 'Conectar por VNC Viewer' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Iniciar Asistencia MSRA' })).toBeEnabled();

    // Menú Más: nbtstat y Refrescar Uptime deshabilitados; tracert y Escáner habilitados
    await page.getByRole('button', { name: 'Más acciones' }).click();
    await expect(page.getByRole('button', { name: 'Ejecutar Nbtstat' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Refrescar Uptime' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Ejecutar Tracert' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Escanear Subred' })).toBeEnabled();

    // Ocultar banner -> muestra ícono sutil en Topbar con tooltip y al cliquearlo restaura el banner
    await page.getByRole('button', { name: 'Ocultar aviso de modo VPN' }).click();
    await expect(banner).toHaveCount(0, { timeout: 5000 });
    const topbarIndicator = page.getByTestId('topbar-vpn-indicator');
    await expect(topbarIndicator).toBeVisible();
    await expect(topbarIndicator).toHaveAttribute('title', /Modo VPN limitado activo/i);
    await topbarIndicator.click();
    await expect(banner).toBeVisible();

    // Reintentar acceso completo -> transiciona a READY y desaparece el banner
    await page.getByRole('button', { name: 'Reintentar acceso completo' }).click();
    await expect(banner).toHaveCount(0, { timeout: 5000 });
    await page.getByRole('button', { name: 'Opciones de conexión remota' }).click();
    await expect(page.getByRole('button', { name: 'Conectar por VNC Viewer' })).toBeEnabled();
    await page.getByRole('button', { name: 'Más acciones' }).click();
    await expect(page.getByRole('button', { name: 'Ejecutar Nbtstat' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Refrescar Uptime' })).toBeEnabled();
  });

  test('bloquea con pantalla de error cuando el gate responde BLOCKED NO_LAN_ROUTE', async () => {
    const blockedPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await setupElectronMock(blockedPage, {
      gateStatus: {
        status: 'BLOCKED',
        code: 'NO_LAN_ROUTE',
        message: 'Sin acceso a la red corporativa',
        source: 'unc',
        configPath: '',
        environment: {
          detectedDomain: 'WORKGROUP',
          isDomainJoined: false,
          note: 'E2E blocked mock',
        },
      },
    });
    await navigateToMainWindow(blockedPage);
    await expect(blockedPage.getByText(/Sin acceso a la red corporativa/i)).toBeVisible({ timeout: 5000 });
    await expect(blockedPage.getByText(/Código de referencia: NO_LAN_ROUTE/)).toBeVisible();
    await blockedPage.close();
  });
});
