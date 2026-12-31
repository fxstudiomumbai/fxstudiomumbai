import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDemoApi, createLiveApi, testConnection } from './api';
import Cleaner from './components/Cleaner';
import Dashboard from './components/Dashboard';
import Files from './components/Files';
import Optimizer from './components/Optimizer';
import Processes from './components/Processes';
import SettingsPage from './components/SettingsPage';
import { Badge } from './components/ui';
import { Ctx, defaultSettings, type AppCtx } from './context';
import type { LogEntry, Settings, SystemStatus, TabId } from './types';
import { fmtBytes } from './utils/format';

const tabs: { id: TabId; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '📊' },
  { id: 'optimize', label: 'Smart Optimize', icon: '⚡' },
  { id: 'processes', label: 'Processes', icon: '🧠' },
  { id: 'files', label: 'Large Files', icon: '🐘' },
  { id: 'cleaner', label: 'Junk Cleaner', icon: '🧹' },
  { id: 'settings', label: 'Settings & Agent', icon: '⚙️' },
];

function usePersisted<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? ({ ...(typeof initial === 'object' && !Array.isArray(initial) ? initial : {}), ...JSON.parse(raw) } as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = useCallback((n: T) => {
    setV(n);
    try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* ignore */ }
  }, [key]);
  return [v, set];
}

export default function App() {
  const [tab, setTab] = useState<TabId>('dashboard');
  const [settings, setSettings] = usePersisted<Settings>('pcg.settings', defaultSettings);
  const [conn, setConnState] = useState({ url: 'http://127.0.0.1:8765', token: '' });
  const [live, setLive] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connError, setConnError] = useState('');
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [freed, setFreed] = usePersisted<{ total: number; history: { t: number; bytes: number; label: string }[] }>('pcg.freed', { total: 0, history: [] });
  const logId = useRef(1);
  const alerted = useRef(false);

  const api = useMemo(() => (live ? createLiveApi(conn.url, conn.token) : createDemoApi()), [live, conn.url, conn.token]);

  const log = useCallback((level: LogEntry['level'], message: string) => {
    setLogs((l) => [{ id: logId.current++, time: Date.now(), level, message }, ...l].slice(0, 100));
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await api.status());
    } catch (e) {
      if (live) {
        log('error', `Lost connection to agent: ${(e as Error).message}`);
        setLive(false); setConnState(c => ({ ...c, token: '' }));
      }
    }
  }, [api, live, log]);

  useEffect(() => {
    setStatus(null);
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (!settings.autoRefresh) return;
    const t = setInterval(refreshStatus, 5000);
    return () => clearInterval(t);
  }, [settings.autoRefresh, refreshStatus]);

  // Disk alert
  useEffect(() => {
    if (!status) return;
    const pct = (status.used / status.total) * 100;
    if (pct >= settings.diskAlertPct && !alerted.current) {
      alerted.current = true;
      log('warn', `${status.drive} is ${pct.toFixed(0)}% full – only ${fmtBytes(status.free)} left`);
    }
    if (pct < settings.diskAlertPct) alerted.current = false;
  }, [status, settings.diskAlertPct, log]);

  const connect = useCallback(async () => {
    setConnecting(true);
    setConnError('');
    try {
      await testConnection(conn.url, conn.token);
      setLive(true);
      log('success', `Connected to PC Guardian agent at ${conn.url}`);
    } catch (e) {
      const msg = (e as Error).message;
      setConnError(msg === 'Failed to fetch' ? 'Cannot reach the agent. Is pc_guardian.py running on that URL?' : msg);
    }
    setConnecting(false);
  }, [conn, log]);

  useEffect(() => {
    try { localStorage.removeItem('pcg.conn') } catch { /* storage disabled */ }
  }, []);

  const ctx: AppCtx = {
    api, settings, setSettings, status, refreshStatus, log, logs,
    addFreed: (bytes, label) => {
      if (bytes <= 0) return;
      setFreed({ total: freed.total + bytes, history: [...freed.history, { t: Date.now(), bytes, label }].slice(-60) });
    },
    freedTotal: freed.total, freedHistory: freed.history,
    navigate: setTab, conn, setConn: setConnState, connect,
    disconnect: () => { setLive(false); setConnState(c => ({ ...c, token: '' })); log('info', 'Disconnected – back to demo mode'); },
    connecting, connError,
  };

  const pct = status ? (status.used / status.total) * 100 : 0;

  return (
    <Ctx.Provider value={ctx}>
      <div className="min-h-screen bg-slate-950 text-slate-200" style={{ backgroundImage: 'radial-gradient(1200px 500px at 10% -10%, rgba(16,185,129,0.12), transparent), radial-gradient(900px 500px at 100% 0%, rgba(34,211,238,0.10), transparent)' }}>
        <div className="mx-auto flex max-w-7xl flex-col gap-6 p-4 lg:flex-row lg:p-6">
          <aside className="lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] lg:w-64 lg:shrink-0">
            <div className="flex h-full flex-col rounded-2xl border border-white/10 bg-slate-900/70 p-4 backdrop-blur">
              <div className="mb-4 flex items-center gap-3 px-1">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-400 text-xl shadow-lg shadow-emerald-500/30">🛡️</div>
                <div>
                  <div className="font-bold leading-tight text-white">PC Guardian</div>
                  <div className="text-xs text-slate-400">Keep your drive lean</div>
                </div>
              </div>

              <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
                {tabs.map((t) => (
                  <button key={t.id} onClick={() => setTab(t.id)}
                    className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${tab === t.id ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'}`}>
                    <span>{t.icon}</span>{t.label}
                  </button>
                ))}
              </nav>

              <div className="mt-4 hidden flex-1 flex-col justify-end gap-3 lg:flex">
                {status && (
                  <div className="rounded-xl bg-white/5 p-3">
                    <div className="mb-1 flex justify-between text-xs text-slate-400"><span>{status.drive} drive</span><span>{pct.toFixed(0)}%</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full rounded-full ${pct >= settings.diskAlertPct ? 'bg-rose-400' : 'bg-emerald-400'}`} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{fmtBytes(status.free)} free</div>
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={live ? 'green' : 'amber'}>{live ? '● Live PC' : '● Demo data'}</Badge>
                  {settings.dryRun && <Badge tone="violet">Dry-run</Badge>}
                </div>
              </div>
            </div>
          </aside>

          <main className="min-w-0 flex-1 pb-10">
            {!live && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-200">
                <span>🧪 You are viewing <b>simulated demo data</b>. Run the Python agent to manage your real PC.</span>
                <button onClick={() => setTab('settings')} className="font-semibold underline underline-offset-2 hover:text-white">Connect agent →</button>
              </div>
            )}
            {live && <p className="mb-3 text-sm text-amber-200">Read-only by default. Changes require --allow-changes, dry-run off and approval in the agent terminal. Home folder only. Trash may still use disk space.</p>}
            {tab === 'dashboard' && <Dashboard key={String(live)} />}
            {tab === 'optimize' && <Optimizer />}
            {tab === 'processes' && <Processes key={String(live)} />}
            {tab === 'files' && <Files key={String(live)} />}
            {tab === 'cleaner' && <Cleaner key={String(live)} />}
            {tab === 'settings' && <SettingsPage />}
          </main>
        </div>
      </div>
    </Ctx.Provider>
  );
}
