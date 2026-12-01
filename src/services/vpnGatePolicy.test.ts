import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  VPN_RESTRICTED_MESSAGES,
  isGateLimited,
  searchTerminalWithGate,
  guardVncInLimitedMode,
  guardDiagnosticCommandInLimitedMode,
  buildSubnetResolversForGate,
} = require('../../electron/vpnGatePolicy.cjs');

describe('vpnGatePolicy (IPC en modo VPN limitado)', () => {
  it('detecta correctamente el estado LIMITED', () => {
    expect(isGateLimited({ status: 'LIMITED', code: 'VPN_LIMITED' })).toBe(true);
    expect(isGateLimited({ status: 'READY', code: 'AUTHORIZED' })).toBe(false);
    expect(isGateLimited(null)).toBe(false);
  });

  it('en estado LIMITED omite SQL y resuelve por red viva', async () => {
    const getTerminalInfo = vi.fn();
    const resolveNetworkTarget = vi.fn().mockResolvedValue({
      hostname: 'PC-VPN-01',
      ip: '192.0.2.88',
    });
    const createLiveNetworkTerminal = vi.fn((hostname, ip) => ({
      pc: hostname,
      ip,
      os: 'Estación de Red Activa',
    }));

    const res = await searchTerminalWithGate({
      query: 'PC-VPN-01',
      gateState: { status: 'LIMITED', code: 'VPN_LIMITED' },
      dbService: { getTerminalInfo },
      dnsResolver: {
        isIpAddress: () => false,
        resolveNetworkTarget,
        createLiveNetworkTerminal,
      },
    });

    expect(getTerminalInfo).not.toHaveBeenCalled();
    expect(resolveNetworkTarget).toHaveBeenCalledWith('PC-VPN-01');
    expect(res.source).toBe('network');
    expect(res.data?.ip).toBe('192.0.2.88');
  });

  it('en estado READY mantiene la consulta SQL normal', async () => {
    const getTerminalInfo = vi.fn().mockResolvedValue({ pc: 'PC-LAN-01', ip: '192.0.2.10' });
    const resolveNetworkTarget = vi.fn().mockResolvedValue({ hostname: 'PC-LAN-01', ip: '192.0.2.10' });

    const res = await searchTerminalWithGate({
      query: 'PC-LAN-01',
      gateState: { status: 'READY', code: 'AUTHORIZED' },
      dbService: { getTerminalInfo },
      dnsResolver: {
        isIpAddress: () => false,
        resolveNetworkTarget,
        createLiveNetworkTerminal: vi.fn(),
      },
    });

    expect(getTerminalInfo).toHaveBeenCalledWith('PC-LAN-01');
    expect(res.source).toBe('sql');
  });

  it('bloquea VNC en modo LIMITED con mensaje descriptivo', () => {
    const blocked = guardVncInLimitedMode({ status: 'LIMITED' });
    expect(blocked).toEqual({
      allowed: false,
      result: {
        success: false,
        vncClosed: true,
        methodUsed: 'none',
        message: VPN_RESTRICTED_MESSAGES.vnc,
      },
    });

    expect(guardVncInLimitedMode({ status: 'READY' })).toEqual({ allowed: true });
  });

  it('bloquea nbtstat y netuser en modo LIMITED pero permite ping, tracert y arp', () => {
    const limited = { status: 'LIMITED' };
    expect(guardDiagnosticCommandInLimitedMode('nbtstat', limited).allowed).toBe(false);
    expect(guardDiagnosticCommandInLimitedMode('netuser', limited).allowed).toBe(false);
    expect(guardDiagnosticCommandInLimitedMode('ping', limited).allowed).toBe(true);
    expect(guardDiagnosticCommandInLimitedMode('tracert', limited).allowed).toBe(true);
    expect(guardDiagnosticCommandInLimitedMode('arp', limited).allowed).toBe(true);
  });

  it('en escáner de subred omite SQL y NetBIOS cuando el gate está LIMITED', async () => {
    const resolvePcFromIp = vi.fn();
    const resolveViaNetbios = vi.fn();
    const resolveViaDns = vi.fn().mockResolvedValue('PC-DNS-01');
    const resolveViaPingA = vi.fn().mockResolvedValue(null);

    const resolvers = buildSubnetResolversForGate({
      gateState: { status: 'LIMITED' },
      resolvePcFromIp,
      resolveViaDns,
      resolveViaNetbios,
      resolveViaPingA,
    });

    for (const fn of resolvers) {
      await fn('192.0.2.50');
    }

    expect(resolvePcFromIp).not.toHaveBeenCalled();
    expect(resolveViaNetbios).not.toHaveBeenCalled();
    expect(resolveViaDns).toHaveBeenCalledWith('192.0.2.50');
    expect(resolveViaPingA).toHaveBeenCalledWith('192.0.2.50');
  });
});
