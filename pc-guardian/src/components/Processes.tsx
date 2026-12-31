import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context';
import type { Proc, StartupItem } from '../types';
import { fmtAge, fmtBytes, MB } from '../utils/format';
import { idleReason, isIdleCandidate, isProtected } from '../utils/idle';
import { Badge, Button, Card, Check, Empty, inputCls, PageHeader, Spinner } from './ui';

type SortKey = 'mem' | 'cpu' | 'name' | 'age';

export default function Processes() {
  const { api, settings, log, refreshStatus } = useApp();
  const [view, setView] = useState<'running' | 'startup'>('running');
  const [procs, setProcs] = useState<Proc[]>([]);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>('mem');
  const [onlyIdle, setOnlyIdle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [startup, setStartup] = useState<StartupItem[]>([]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setProcs(await api.processes());
    } catch (e) {
      log('error', `Could not list processes: ${(e as Error).message}`);
    }
    setLoading(false);
  }, [api, log]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!settings.autoRefresh || view !== 'running') return;
    const t = setInterval(() => load(true), 6000);
    return () => clearInterval(t);
  }, [settings.autoRefresh, load, view]);
  useEffect(() => {
    if (view === 'startup') api.startup().then(setStartup).catch((e) => log('error', e.message));
  }, [view, api, log]);

  const rows = useMemo(() => {
    const list = procs.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) && (!onlyIdle || isIdleCandidate(p, settings)));
    const cmp: Record<SortKey, (a: Proc, b: Proc) => number> = {
      mem: (a, b) => b.memMB - a.memMB, cpu: (a, b) => b.cpu - a.cpu,
      name: (a, b) => a.name.localeCompare(b.name), age: (a, b) => b.ageMin - a.ageMin,
    };
    return [...list].sort(cmp[sort]);
  }, [procs, q, onlyIdle, sort, settings]);

  const idleAll = procs.filter((p) => isIdleCandidate(p, settings));
  const selProcs = procs.filter((p) => sel.has(p.pid));
  const selMem = selProcs.reduce((a, b) => a + b.memMB, 0);

  const toggle = (pid: number, v: boolean) => {
    const n = new Set(sel);
    if (v) n.add(pid); else n.delete(pid);
    setSel(n);
  };

  const closeSelected = async () => {
    const targets = selProcs.filter((p) => !isProtected(p, settings));
    if (!targets.length) return;
    if (settings.dryRun) {
      log('info', `[dry-run] would close ${targets.length} processes (${fmtBytes(selMem * MB)} RAM)`);
      setSel(new Set());
      return;
    }
    if (!window.confirm(`Close ${targets.length} process(es)? Unsaved data in them will be lost.`)) return;
    setBusy(true);
    try {
      const r = await api.kill(targets.map((t) => t.pid));
      log('success', `Closed ${r.killed.length} process(es), freed ~${fmtBytes(r.freedMB * MB)} RAM`);
      r.failed.forEach((f) => log('warn', `PID ${f.pid}: ${f.reason}`));
      setSel(new Set());
      await load(true);
      refreshStatus();
    } catch (e) {
      log('error', `Close failed: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  const disableStartup = async (s: StartupItem) => {
    if (settings.dryRun) return log('info', `[dry-run] would disable startup item ${s.name}`);
    try {
      await api.disableStartup(s.id);
      setStartup((x) => x.filter((i) => i.id !== s.id));
      log('success', `Disabled startup item: ${s.name}`);
    } catch (e) {
      log('error', `${s.name}: ${(e as Error).message}`);
    }
  };

  const th = (label: string, key: SortKey, cls = '') => (
    <th className={`cursor-pointer select-none px-3 py-2 text-left font-medium hover:text-white ${cls}`} onClick={() => setSort(key)}>
      {label}{sort === key ? ' ↓' : ''}
    </th>
  );

  return (
    <div>
      <PageHeader
        title="Background processes"
        subtitle="Programs with no window, no foreground focus and almost no CPU are flagged as idle. System-critical and protected programs can never be closed."
        actions={
          <div className="flex rounded-xl bg-white/5 p-1">
            {(['running', 'startup'] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${view === v ? 'bg-white/15 text-white' : 'text-slate-400'}`}>
                {v === 'running' ? 'Running' : 'Startup apps'}
              </button>
            ))}
          </div>
        }
      />

      {view === 'running' ? (
        <>
          <Card className="mb-4 !p-4">
            <div className="flex flex-wrap items-center gap-3">
              <input className={`${inputCls} max-w-xs`} placeholder="Search process…" value={q} onChange={(e) => setQ(e.target.value)} />
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <Check checked={onlyIdle} onChange={setOnlyIdle} /> Idle only
              </label>
              <Button onClick={() => setSel(new Set(idleAll.map((p) => p.pid)))} disabled={!idleAll.length}>
                💤 Select all idle ({idleAll.length})
              </Button>
              <Button variant="ghost" onClick={() => load()}>↻ Refresh</Button>
              <div className="ml-auto flex items-center gap-3">
                {sel.size > 0 && <span className="text-sm text-slate-400">{sel.size} selected · ~{fmtBytes(selMem * MB)} RAM</span>}
                <Button variant="danger" loading={busy} disabled={!sel.size} onClick={closeSelected}>
                  {settings.dryRun ? 'Simulate close' : 'Close selected'}
                </Button>
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden !p-0">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-slate-400"><Spinner /> Sampling processes…</div>
            ) : rows.length === 0 ? (
              <Empty icon="🔎" title="No processes match" text="Try clearing the search or the idle filter." />
            ) : (
              <div className="max-h-[560px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="w-10 px-3 py-2" />
                      {th('Name', 'name')}
                      <th className="px-3 py-2 text-left font-medium">PID</th>
                      {th('CPU', 'cpu')}
                      {th('Memory', 'mem')}
                      {th('Running', 'age', 'hidden sm:table-cell')}
                      <th className="px-3 py-2 text-left font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => {
                      const prot = isProtected(p, settings);
                      const idle = isIdleCandidate(p, settings);
                      return (
                        <tr key={p.pid} className={`border-t border-white/5 ${sel.has(p.pid) ? 'bg-emerald-400/5' : 'hover:bg-white/[0.03]'}`}>
                          <td className="px-3 py-2"><Check checked={sel.has(p.pid)} disabled={prot} onChange={(v) => toggle(p.pid, v)} /></td>
                          <td className="px-3 py-2 font-medium text-white">{p.name}{p.protected && <span className="ml-2 text-xs">🔒</span>}</td>
                          <td className="px-3 py-2 text-slate-400">{p.pid}</td>
                          <td className="px-3 py-2 tabular-nums text-slate-200">{p.cpu.toFixed(1)}%</td>
                          <td className="px-3 py-2 tabular-nums text-slate-200">{fmtBytes(p.memMB * MB)}</td>
                          <td className="hidden px-3 py-2 text-slate-400 sm:table-cell">{fmtAge(p.ageMin)}</td>
                          <td className="px-3 py-2">
                            <Badge tone={idle ? 'amber' : prot ? 'slate' : p.foreground ? 'blue' : 'green'}>{idleReason(p, settings)}</Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : (
        <Card>
          <p className="mb-4 text-sm text-slate-400">Apps that launch with Windows keep running in the background. Disabling a startup item does not uninstall the app (a backup of the entry is saved by the agent).</p>
          {startup.length === 0 ? (
            <Empty icon="🚀" title="No startup items" text="Nothing to manage here, or the agent cannot read the startup list on this OS." />
          ) : (
            <div className="space-y-2">
              {startup.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/5 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-semibold text-white">{s.name}
                      <Badge tone={s.impact === 'High' ? 'red' : s.impact === 'Medium' ? 'amber' : 'green'}>{s.impact} impact</Badge>
                      <Badge>{s.scope === 'user' ? 'Current user' : 'All users'}</Badge>
                    </div>
                    <div className="truncate font-mono text-xs text-slate-500">{s.command}</div>
                  </div>
                  <Button disabled={api.mode === 'live' || settings.dryRun} onClick={() => disableStartup(s)}>Disable</Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
