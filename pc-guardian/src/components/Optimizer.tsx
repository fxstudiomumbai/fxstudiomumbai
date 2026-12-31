import { useState } from 'react';
import { useApp } from '../context';
import { fmtBytes, MB, sleep } from '../utils/format';
import { isIdleCandidate } from '../utils/idle';
import { Button, Card, Check, PageHeader, Spinner } from './ui';

type StepState = 'idle' | 'running' | 'done' | 'skipped' | 'error';
interface Step { id: string; label: string; desc: string; state: StepState; result: string }

const initial: Step[] = [
  { id: 'analyze', label: 'Analyze system', desc: 'Read disk, memory and process information', state: 'idle', result: '' },
  { id: 'procs', label: 'Close idle background programs', desc: 'Only windowless, low-CPU, unprotected processes', state: 'idle', result: '' },
  { id: 'junk', label: 'Clean safe junk', desc: 'Temp files, caches, thumbnails, crash dumps', state: 'idle', result: '' },
  { id: 'big', label: 'Hunt for large files', desc: 'Report-only: lists what to review next', state: 'idle', result: '' },
];

export default function Optimizer() {
  const { api, settings, log, addFreed, refreshStatus, navigate } = useApp();
  const [steps, setSteps] = useState<Step[]>(initial);
  const [enabled, setEnabled] = useState<Record<string, boolean>>({ procs: true, junk: true, big: true });
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<{ bytes: number; ramMB: number; procs: number; bigBytes: number } | null>(null);

  const set = (id: string, patch: Partial<Step>) => setSteps((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const run = async () => {
    setRunning(true);
    setSummary(null);
    setSteps(initial.map((s) => ({ ...s, state: s.id !== 'analyze' && !enabled[s.id] ? 'skipped' : 'idle' })));
    const sum = { bytes: 0, ramMB: 0, procs: 0, bigBytes: 0 };
    const dry = settings.dryRun;
    log('info', `Smart Optimize started${dry ? ' (dry-run)' : ''}`);

    try {
      set('analyze', { state: 'running' });
      const st = await api.status();
      const procs = await api.processes();
      await sleep(400);
      set('analyze', { state: 'done', result: `${st.drive} ${fmtBytes(st.free)} free · ${procs.length} processes` });

      if (enabled.procs) {
        set('procs', { state: 'running' });
        const idle = procs.filter((p) => isIdleCandidate(p, settings));
        if (idle.length === 0) set('procs', { state: 'done', result: 'No idle programs found' });
        else if (dry) {
          sum.procs = idle.length;
          sum.ramMB = idle.reduce((a, b) => a + b.memMB, 0);
          set('procs', { state: 'done', result: `[dry-run] would close ${idle.length}: ${idle.slice(0, 3).map((p) => p.name).join(', ')}…` });
        } else {
          const r = await api.kill(idle.map((p) => p.pid));
          sum.procs = r.killed.length;
          sum.ramMB = r.freedMB;
          set('procs', { state: 'done', result: `Closed ${r.killed.length} · freed ${fmtBytes(r.freedMB * MB)} RAM${r.failed.length ? ` · ${r.failed.length} skipped` : ''}` });
          log('success', `Closed ${r.killed.length} idle processes`);
        }
      }

      if (enabled.junk) {
        set('junk', { state: 'running' });
        const junk = await api.junk();
        const safe = junk.filter((j) => j.risk === 'safe' && j.size > 0);
        const bytes = safe.reduce((a, b) => a + b.size, 0);
        if (!safe.length) set('junk', { state: 'done', result: 'Already clean' });
        else if (dry) {
          sum.bytes += bytes;
          set('junk', { state: 'done', result: `[dry-run] would free ${fmtBytes(bytes)}` });
        } else {
          const r = await api.clean(safe.map((j) => j.id));
          sum.bytes += r.freed;
          addFreed(r.freed, 'Smart Optimize');
          set('junk', { state: 'done', result: `Freed ${fmtBytes(r.freed)} from ${safe.length} categories` });
          log('success', `Junk cleaned: ${fmtBytes(r.freed)}`);
        }
      }

      if (enabled.big) {
        set('big', { state: 'running' });
        const r = await api.largeFiles(settings.scanPath, Math.max(settings.minFileMB, 500), 20);
        sum.bigBytes = r.files.reduce((a, b) => a + b.size, 0);
        set('big', { state: 'done', result: `${r.files.length} files ≥ 500 MB = ${fmtBytes(sum.bigBytes)} to review` });
      }

      setSummary(sum);
      log('success', `Smart Optimize finished${dry ? ' (dry-run)' : ''}: ${fmtBytes(sum.bytes)} disk, ${fmtBytes(sum.ramMB * MB)} RAM`);
      refreshStatus();
    } catch (e) {
      setSteps((all) => all.map((s) => (s.state === 'running' ? { ...s, state: 'error', result: (e as Error).message } : s)));
      log('error', `Optimize failed: ${(e as Error).message}`);
    }
    setRunning(false);
  };

  const icon = (s: StepState) =>
    s === 'running' ? <Spinner className="text-cyan-300" /> :
    s === 'done' ? <span className="text-emerald-300">✔</span> :
    s === 'error' ? <span className="text-rose-300">✖</span> :
    s === 'skipped' ? <span className="text-slate-500">–</span> : <span className="text-slate-600">○</span>;

  return (
    <div>
      <PageHeader
        title="Smart Optimize"
        subtitle="One click: close idle background programs, clean safe junk and surface the biggest space hogs."
        actions={<Button variant="primary" loading={running} onClick={run} className="!px-6 !py-3 !text-base">{settings.dryRun ? '▶ Run (dry-run)' : '⚡ Optimize now'}</Button>}
      />

      {settings.dryRun && (
        <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">
          🧪 Dry-run mode is ON – nothing will be closed or deleted. Switch it off in Settings to apply changes.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="space-y-1">
            {steps.map((s, i) => (
              <div key={s.id} className="flex items-start gap-4 rounded-xl p-3 hover:bg-white/[0.03]">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/5 text-sm">{icon(s.state)}</div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{i + 1}. {s.label}</div>
                  <div className="text-xs text-slate-400">{s.desc}</div>
                  {s.result && <div className={`mt-1 text-sm ${s.state === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>{s.result}</div>}
                </div>
                {s.id !== 'analyze' && (
                  <Check checked={!!enabled[s.id]} disabled={running} onChange={(v) => setEnabled({ ...enabled, [s.id]: v })} />
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <div className="text-sm font-semibold text-slate-300">Result</div>
          {!summary ? (
            <div className="flex h-full min-h-[180px] items-center justify-center text-center text-sm text-slate-500">
              {running ? 'Working…' : 'Press “Optimize now” to start.'}
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="rounded-xl bg-emerald-400/10 p-4 text-center">
                <div className="text-xs uppercase tracking-wide text-emerald-200">{settings.dryRun ? 'Would free on disk' : 'Freed on disk'}</div>
                <div className="text-4xl font-bold text-emerald-300">{fmtBytes(summary.bytes)}</div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl bg-white/5 p-3"><div className="text-lg font-bold text-white">{summary.procs}</div><div className="text-xs text-slate-400">programs closed</div></div>
                <div className="rounded-xl bg-white/5 p-3"><div className="text-lg font-bold text-white">{fmtBytes(summary.ramMB * MB)}</div><div className="text-xs text-slate-400">RAM released</div></div>
              </div>
              {summary.bigBytes > 0 && (
                <Button className="w-full" onClick={() => navigate('files')}>Review {fmtBytes(summary.bigBytes)} of large files →</Button>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
