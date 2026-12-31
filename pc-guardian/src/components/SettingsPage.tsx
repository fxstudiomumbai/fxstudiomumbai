import { useState } from 'react';
import agentSource from '../../backend/pc_guardian.py?raw';
import { useApp } from '../context';
import { Badge, Button, Card, inputCls, PageHeader, Toggle } from './ui';

export default function SettingsPage() {
  const { settings, setSettings, conn, setConn, connect, disconnect, connecting, connError, api } = useApp();
  const [showCode, setShowCode] = useState(false);
  const [newProtected, setNewProtected] = useState('');
  const up = (patch: Partial<typeof settings>) => setSettings({ ...settings, ...patch });
  const live = api.mode === 'live';

  const download = () => {
    const blob = new Blob([agentSource], { type: 'text/x-python' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pc_guardian.py';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Settings & agent" subtitle="Connect the dashboard to the Python agent running on your PC, and tune how aggressive the cleanup is." />

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <div className="font-semibold text-white">1 · Python agent connection</div>
          <Badge tone={live ? 'green' : 'amber'}>{live ? 'Connected – real PC' : 'Demo mode (simulated data)'}</Badge>
        </div>
        <ol className="mb-4 list-inside list-decimal space-y-1 text-sm text-slate-400">
          <li>Install Python 3.12+ and run <code className="rounded bg-black/40 px-1.5 py-0.5 text-emerald-300">pip install psutil send2trash</code></li>
          <li>Keep PC-Guardian.html beside the backend folder. From the project folder run <code className="rounded bg-black/40 px-1.5 py-0.5 text-emerald-300">python backend/pc_guardian.py</code> as a regular user. Open the printed local URL.</li>
          <li>Enter the session token only at http://127.0.0.1:8765/ and press Connect. Restart with --allow-changes for manual approvals.</li>
        </ol>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input className={inputCls} value={conn.url} readOnly placeholder="http://127.0.0.1:8765" />
          <input className={inputCls} disabled={live || connecting || location.origin !== conn.url} autoComplete="off" type="password" value={conn.token} onChange={(e) => setConn({ ...conn, token: e.target.value })} placeholder="Agent token" />
          {live ? (
            <Button onClick={disconnect}>Disconnect</Button>
          ) : (
            <Button variant="primary" disabled={!conn.token} loading={connecting} onClick={connect}>Connect</Button>
          )}
        </div>
        {connError && <div className="mt-2 text-sm text-rose-300">⚠ {connError}</div>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={download}>⬇ Download pc_guardian.py</Button>
          <Button variant="ghost" onClick={() => setShowCode(!showCode)}>{showCode ? 'Hide' : 'View'} source</Button>
        </div>
        {showCode && (
          <pre className="mt-3 max-h-96 overflow-auto rounded-xl bg-black/50 p-4 text-xs leading-relaxed text-slate-300">{agentSource}</pre>
        )}
      </Card>

      <Card>
        <div className="mb-4 font-semibold text-white">2 · Preferences</div>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <Toggle checked={settings.dryRun} onChange={(v) => up({ dryRun: v })} label="Dry-run mode (simulate, never change anything)" />
            <Toggle checked={settings.autoRefresh} onChange={(v) => up({ autoRefresh: v })} label="Auto-refresh stats & processes" />
          </div>
          <div className="space-y-4">
            <div>
              <label className="mb-1 flex justify-between text-sm text-slate-300"><span>Disk alert threshold</span><b>{settings.diskAlertPct}%</b></label>
              <input type="range" min={50} max={98} value={settings.diskAlertPct} onChange={(e) => up({ diskAlertPct: +e.target.value })} className="w-full accent-emerald-400" />
            </div>
            <div>
              <label className="mb-1 flex justify-between text-sm text-slate-300"><span>“Idle” means CPU ≤</span><b>{settings.cpuIdleThreshold}%</b></label>
              <input type="range" min={0} max={5} step={0.5} value={settings.cpuIdleThreshold} onChange={(e) => up({ cpuIdleThreshold: +e.target.value })} className="w-full accent-emerald-400" />
            </div>
            <div>
              <label className="mb-1 flex justify-between text-sm text-slate-300"><span>Ignore processes smaller than</span><b>{settings.minMemMB} MB</b></label>
              <input type="range" min={0} max={200} step={5} value={settings.minMemMB} onChange={(e) => up({ minMemMB: +e.target.value })} className="w-full accent-emerald-400" />
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <div className="mb-1 font-semibold text-white">3 · Never-close list</div>
        <p className="mb-3 text-sm text-slate-400">Processes on this list are never selected or closed, even if idle.</p>
        <div className="mb-3 flex flex-wrap gap-2">
          {settings.protectedExtra.map((n) => (
            <span key={n} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-sm text-slate-200">
              {n}
              <button className="text-slate-400 hover:text-rose-300" onClick={() => up({ protectedExtra: settings.protectedExtra.filter((x) => x !== n) })}>×</button>
            </span>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          const v = newProtected.trim().toLowerCase();
          if (v && !settings.protectedExtra.includes(v)) up({ protectedExtra: [...settings.protectedExtra, v] });
          setNewProtected('');
        }}>
          <input className={`${inputCls} max-w-xs`} placeholder="e.g. obs64.exe" value={newProtected} onChange={(e) => setNewProtected(e.target.value)} />
          <Button type="submit">Add</Button>
        </form>
      </Card>
    </div>
  );
}
