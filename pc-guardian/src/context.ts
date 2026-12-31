import { createContext, useContext } from 'react';
import type { Api, LogEntry, Settings, SystemStatus, TabId } from './types';

export interface AppCtx {
  api: Api;
  settings: Settings;
  setSettings: (s: Settings) => void;
  status: SystemStatus | null;
  refreshStatus: () => Promise<void>;
  log: (level: LogEntry['level'], message: string) => void;
  logs: LogEntry[];
  addFreed: (bytes: number, label: string) => void;
  freedTotal: number;
  freedHistory: { t: number; bytes: number; label: string }[];
  navigate: (tab: TabId) => void;
  conn: { url: string; token: string };
  setConn: (c: { url: string; token: string }) => void;
  connect: () => Promise<void>;
  disconnect: () => void;
  connecting: boolean;
  connError: string;
}

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('Missing context');
  return c;
}

export const defaultSettings: Settings = {
  diskAlertPct: 85,
  cpuIdleThreshold: 1,
  minMemMB: 20,
  minFileMB: 100,
  scanPath: '~',
  dryRun: true,
  autoRefresh: true,
  protectedExtra: ['code.exe', 'chrome.exe'],
};
