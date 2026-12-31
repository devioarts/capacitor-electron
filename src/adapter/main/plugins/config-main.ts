// Main-process provider for renderer-side switches that choose native vs web Capacitor implementations.
import { app } from 'electron';
import { resolveAppProtocolConfig, trustedIpcOn } from '@devioarts/electron/main';
import { createCapacitorFileProtocolRoots, createCapacitorFileSrcMappings } from '../capacitor-protocol.js';
import { getCapacitorRuntimeConfig } from '../runtime-config.js';

type BuiltinCapacitorConfig = {
  preferences: boolean;
};

type CapacitorFileSrcConfig = {
  enabled: boolean;
  roots: {
    name: string;
    fileUrlPrefix: string;
    urlPrefix: string;
  }[];
};

function getBuiltinCapacitorConfig(): BuiltinCapacitorConfig {
  const cfg = getCapacitorRuntimeConfig();

  return {
    preferences: cfg?.capacitorPlugins?.preferences !== false,
  };
}

function getCapacitorFileSrcConfig(): CapacitorFileSrcConfig {
  const cfg = getCapacitorRuntimeConfig();
  const appConfig = cfg?.app ?? {};

  if (!app.isPackaged || appConfig.loadMode !== 'protocol') {
    return { enabled: false, roots: [] };
  }

  const protocolConfig = resolveAppProtocolConfig(appConfig.protocol);
  return {
    enabled: true,
    roots: createCapacitorFileSrcMappings(protocolConfig, createCapacitorFileProtocolRoots()),
  };
}

trustedIpcOn('CapElectron-getBuiltinCapacitorConfig', (event) => {
  event.returnValue = getBuiltinCapacitorConfig();
});

trustedIpcOn('CapElectron-getCapacitorFileSrcConfig', (event) => {
  event.returnValue = getCapacitorFileSrcConfig();
});
