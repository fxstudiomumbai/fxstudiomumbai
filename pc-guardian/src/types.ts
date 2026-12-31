export interface SystemStatus {
  hostname: string;
  os: string;
  drive: string;
  total: number;
  used: number;
  free: number;
  cpu: number;
  ramTotal: number;
  ramUsed: number;
  uptime: number;
  isAdmin: boolean;
}

export interface Proc {
  pid: number;
  name: string;
  cpu: number;
  memMB: number;
  threads: number;
  ageMin: number;
  hasWindow: boolean;
  foreground: boolean;
  protected: boolean;
  user: string;
}

export interface FileItem {
  path: string;
  size: number;
  modified: number;
}

export interface FolderItem {
  path: string;
  size: number;
  files: number;
}

export interface DupGroup {
  id: string;
  size: number;
  files: string[];
}

export interface JunkCat {
  id: string;
  label: string;
  description: string;
  risk: 'safe' | 'low' | 'medium';
  size: number;
  files: number;
}

export interface StartupItem {
  id: string;
  name: string;
  command: string;
  scope: 'user' | 'machine';
  impact: 'High' | 'Medium' | 'Low';
  enabled: boolean;
}

export interface AdvancedAction {
  id: string;
  label: string;
  description: string;
  estimate: number;
  needsAdmin: boolean;
}

export interface LogEntry {
  id: number;
  time: number;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

export interface Settings {
  diskAlertPct: number;
  cpuIdleThreshold: number;
  minMemMB: number;
  minFileMB: number;
  scanPath: string;
  dryRun: boolean;
  autoRefresh: boolean;
  protectedExtra: string[];
}

export interface KillResult {
  killed: number[];
  failed: { pid: number; reason: string }[];
  freedMB: number;
}

export interface Api {
  mode: 'live' | 'demo';
  status(): Promise<SystemStatus>;
  processes(): Promise<Proc[]>;
  kill(pids: number[], force?: boolean): Promise<KillResult>;
  largeFiles(path: string, minMB: number, limit: number): Promise<{ files: FileItem[]; scanned: number; seconds: number }>;
  folders(path: string): Promise<FolderItem[]>;
  duplicates(path: string, minMB: number): Promise<DupGroup[]>;
  deleteFiles(paths: string[]): Promise<{ deleted: number; freed: number; failed: string[] }>;
  junk(): Promise<JunkCat[]>;
  clean(ids: string[]): Promise<{ freed: number; results: Record<string, number> }>;
  startup(): Promise<StartupItem[]>;
  disableStartup(id: string): Promise<void>;
  advanced(): Promise<AdvancedAction[]>;
  runAdvanced(id: string): Promise<{ freed: number; message: string }>;
}

export type TabId = 'dashboard' | 'optimize' | 'processes' | 'files' | 'cleaner' | 'settings';
