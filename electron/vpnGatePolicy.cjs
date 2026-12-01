const VPN_RESTRICTED_MESSAGES = {
  vnc: 'VNC deshabilitado en Modo VPN limitado: el puerto VNC está filtrado y la clave corporativa no está disponible.',
  nbtstat: 'nbtstat -A deshabilitado en Modo VPN limitado: NetBIOS (137/139) está filtrado por la VPN.',
  netuser: 'Consulta de cuenta AD (net user /domain) deshabilitada en Modo VPN limitado: requiere equipo unido al dominio.',
};

function isGateLimited(gateState) {
  return Boolean(gateState && gateState.status === 'LIMITED');
}

function guardVncInLimitedMode(gateState) {
  if (!isGateLimited(gateState)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    result: {
      success: false,
      vncClosed: true,
      methodUsed: 'none',
      message: VPN_RESTRICTED_MESSAGES.vnc,
    },
  };
}

function guardDiagnosticCommandInLimitedMode(command, gateState) {
  if (!isGateLimited(gateState)) {
    return { allowed: true };
  }
  if (command === 'nbtstat') {
    return { allowed: false, message: VPN_RESTRICTED_MESSAGES.nbtstat };
  }
  if (command === 'netuser') {
    return { allowed: false, message: VPN_RESTRICTED_MESSAGES.netuser };
  }
  return { allowed: true };
}

function buildSubnetResolversForGate({
  gateState,
  resolvePcFromIp,
  resolveViaDns,
  resolveViaNetbios,
  resolveViaPingA,
}) {
  if (isGateLimited(gateState)) {
    return [resolveViaDns, resolveViaPingA].filter((fn) => typeof fn === 'function');
  }
  return [resolvePcFromIp, resolveViaDns, resolveViaNetbios, resolveViaPingA].filter(
    (fn) => typeof fn === 'function'
  );
}

async function searchTerminalWithGate({ query, gateState, dbService, dnsResolver }) {
  const cleanQuery = typeof query === 'string' ? query.trim() : '';
  const limited = isGateLimited(gateState);

  const earlyDnsPromise =
    !limited && cleanQuery && !dnsResolver.isIpAddress(cleanQuery)
      ? dnsResolver.resolveNetworkTarget(cleanQuery, undefined, undefined, 1000).catch(() => null)
      : null;

  if (!limited) {
    try {
      const raw = await dbService.getTerminalInfo(query);
      if (raw) {
        let ip = raw.ip || '';
        const dnsTarget = raw.pc || cleanQuery;

        try {
          const netTarget =
            earlyDnsPromise && dnsTarget.toLowerCase() === cleanQuery.toLowerCase()
              ? await earlyDnsPromise
              : await dnsResolver.resolveNetworkTarget(dnsTarget, undefined, undefined, ip ? 1000 : 2500);
          if (netTarget && netTarget.ip) {
            ip = netTarget.ip;
          }
        } catch {}

        const data = {
          pc: raw.pc || '',
          ip: ip,
          mac: raw.Macadrress || raw.mac || '',
          os: raw.Sist_operativo || raw.os || '',
          servicePack: raw.ServPack || raw.servicePack || '',
          cpuModel: raw.ModeloYprocesador || raw.cpuModel || '',
          ram: raw.ram || '',
          antivirusVersion: raw.version_AV || raw.antivirusVersion || '',
          ieVersion: raw.IE || raw.ieVersion || '',
          userNt: raw.userNt || '',
          architecture: raw.Arquitectura || raw.architecture || '',
          surveyDate: raw.Fecha_Relevada || raw.surveyDate || '',
          uptimeText: raw.uptimeText || 'Sin registro en vivo',
          location: raw.location || '',
          costCenter: raw.costCenter || '',
          alerts: raw.alerts || [],
          resetHistory: raw.resetHistory || [],
        };
        return { source: 'sql', data };
      }
    } catch (err) {
      console.warn('SQL lookup failed, checking network:', err.message);
    }
  }

  try {
    const netTarget = (earlyDnsPromise && (await earlyDnsPromise)) || (await dnsResolver.resolveNetworkTarget(query));
    if (netTarget && netTarget.ip) {
      const data = dnsResolver.createLiveNetworkTerminal(netTarget.hostname, netTarget.ip);
      return { source: 'network', data };
    }
  } catch {}

  return { source: 'mock', data: null };
}

module.exports = {
  VPN_RESTRICTED_MESSAGES,
  isGateLimited,
  guardVncInLimitedMode,
  guardDiagnosticCommandInLimitedMode,
  buildSubnetResolversForGate,
  searchTerminalWithGate,
};
