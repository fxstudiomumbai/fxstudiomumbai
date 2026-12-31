import { useEffect, useState } from 'react';
import { useApp } from '../context';
import type { JunkCat, Proc } from '../types';
import { fmtBytes, fmtDate, fmtDuration, GB } from '../utils/format';
import { isIdleCandidate } from '../utils/idle';
import { Badge, Bar, Button, Card, PageHeader } from './ui';

function Gauge({ pct, danger }: { pct: number; danger: boolean }) {
  const r = 78;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 200 200" className="h-52 w-52 -rotate-90">
      <defs>
        <linearGradient id="g1" x1="0" x2="1">
          <stop offset="0%" stopColor={danger ? '#fb7185' : '#34d399'} />
          <stop offset="100%" stopColor={danger ? '#f59e0b' : '#22d3ee'} />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="16" />
      <circle
        cx="100" cy="100" r={r} fill="none" stroke="url(#g1)" strokeWidth="16" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100}
        style={{ transition: 'stroke-dashoffset 0.8s ease' }}
      />
    </svg>
  );
}

export default function Dashboard() {
  const { status, settings, api, navigate, freedTotal, freedHistory, logs } = useApp();
  const [junk, setJunk] = useState<JunkCat[] | null>(null);
  const [procs, setProcs] = useState<Proc[] | null>(null);

  useEffect(() => {
    let alive = true;
    api.junk().then((j) => alive && setJunk(j)).catch(() => alive && setJunk([]));
    api.processes().then((p) => alive && setProcs(p)).catch(() => alive && setProcs([]));
    return () => { alive = false; };
  }, [api]);

  if (!status) {
    return <div className="py-20 text-center text-slate-400">Reading system information…</div>;
  }

  const pct = (status.used / status.total) * 100;
  const danger = pct >= settings.diskAlertPct;
  const ramPct = (status.ramUsed / status.ramTotal) * 100;
  const junkTotal = junk?.reduce((a, b) => a + b.size, 0) ?? 0;
  const idle = procs?.filter((p) => isIdleCandidate(p, settings)) ?? [];
  const idleMem = idle.reduce((a, b) => a + b.memMB, 0);

  // Health score: disk 50%, RAM 20%, CPU 10%, clutter 20%
  const score = Math.round(
    Math.max(0, 100 - Math.max(0, pct - 60) * 1.25 - Math.max(0, ramPct - 60) * 0.5 - status.cpu * 0.1 -
      Math.min(20, junkTotal / GB * 1.5) - Math.min(10, idle.length * 0.8)),
  );
  const scoreTone = score >= 80 ? 'green' : score >= 55 ? 'amber' : 'red';

  const recs: { icon: string; title: string; text: string; action: string; tab: 'cleaner' | 'processes' | 'files' | 'optimize' }[] = [];
  if (junkTotal > 0.5 * GB) recs.push({ icon: '🧹', title: `${fmtBytes(junkTotal)} of junk found`, text: 'Temp files, caches and crash dumps are safe to remove.', action: 'Open cleaner', tab: 'cleaner' });
  if (idle.length > 0) recs.push({ icon: '💤', title: `${idle.length} idle background processes`, text: `Closing them frees about ${fmtBytes(idleMem * 1024 * 1024)} of RAM.`, action: 'Review processes', tab: 'processes' });
  if (danger) recs.push({ icon: '🚨', title: `${status.drive} is ${pct.toFixed(0)}% full`, text: 'Find the biggest files and duplicates to reclaim space fast.', action: 'Find large files', tab: 'files' });
  if (recs.length === 0) recs.push({ icon: '✅', title: 'All good', text: 'Nothing urgent. Run a Smart Optimize now and then to stay lean.', action: 'Smart optimize', tab: 'optimize' });

  const maxHist = Math.max(1, ...freedHistory.map((h) => h.bytes));

  return (
    <div>
      <PageHeader
        title="System overview"
        subtitle={`${status.hostname} · ${status.os} · up ${fmtDuration(status.uptime)}`}
        actions={<Button variant="primary" onClick={() => navigate('optimize')}>⚡ Smart Optimize</Button>}
      />

      {danger && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-200">
          <span>⚠️ <b>{status.drive}</b> usage ({pct.toFixed(1)}%) is above your {settings.diskAlertPct}% alert threshold. Only {fmtBytes(status.free)} left.</span>
          <Button variant="danger" onClick={() => navigate('optimize')}>Free space now</Button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="flex flex-col items-center justify-center lg:row-span-2">
          <div className="relative">
            <Gauge pct={pct} danger={danger} />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className="text-4xl font-bold text-white">{pct.toFixed(0)}%</div>
              <div className="text-xs uppercase tracking-widest text-slate-400">{status.drive} used</div>
            </div>
          </div>
          <div className="mt-4 grid w-full grid-cols-3 gap-2 text-center">
            {[['Used', status.used], ['Free', status.free], ['Total', status.total]].map(([l, v]) => (
              <div key={l as string} className="rounded-xl bg-white/5 p-2">
                <div className="text-[11px] uppercase text-slate-400">{l as string}</div>
                <div className="text-sm font-semibold text-white">{fmtBytes(v as number)}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-slate-300">Health score</div>
            <Badge tone={scoreTone}>{score >= 80 ? 'Healthy' : score >= 55 ? 'Needs attention' : 'Critical'}</Badge>
          </div>
          <div className="mt-2 text-5xl font-bold text-white">{score}<span className="text-lg text-slate-500">/100</span></div>
          <Bar pct={score} tone={scoreTone} className="mt-3" />
          <p className="mt-3 text-xs text-slate-400">Based on disk fill, memory pressure, CPU load, junk volume and idle background apps.</p>
        </Card>

        <Card>
          <div className="space-y-4">
            <div>
              <div className="mb-1 flex justify-between text-sm"><span className="text-slate-300">CPU</span><span className="font-semibold text-white">{status.cpu.toFixed(0)}%</span></div>
              <Bar pct={status.cpu} tone={status.cpu > 80 ? 'red' : 'blue'} />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-sm"><span className="text-slate-300">Memory</span><span className="font-semibold text-white">{fmtBytes(status.ramUsed)} / {fmtBytes(status.ramTotal)}</span></div>
              <Bar pct={ramPct} tone={ramPct > 85 ? 'red' : ramPct > 70 ? 'amber' : 'violet'} />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-sm"><span className="text-slate-300">Reclaimable junk</span><span className="font-semibold text-white">{junk ? fmtBytes(junkTotal) : '…'}</span></div>
              <Bar pct={(junkTotal / GB) * 8} tone="amber" />
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <div className="mb-3 text-sm font-semibold text-slate-300">Recommendations</div>
          <div className="space-y-2">
            {recs.map((r) => (
              <div key={r.title} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/5 p-3">
                <div className="text-2xl">{r.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{r.title}</div>
                  <div className="text-sm text-slate-400">{r.text}</div>
                </div>
                <Button onClick={() => navigate(r.tab)}>{r.action}</Button>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <div className="flex items-end justify-between">
            <div>
              <div className="text-sm font-semibold text-slate-300">Space recovered (all time)</div>
              <div className="mt-1 text-3xl font-bold text-emerald-300">{fmtBytes(freedTotal)}</div>
            </div>
            <div className="text-xs text-slate-500">{freedHistory.length} cleanups</div>
          </div>
          <div className="mt-4 flex h-24 items-end gap-1.5">
            {freedHistory.length === 0 && <div className="m-auto text-sm text-slate-500">No cleanups yet – run one!</div>}
            {freedHistory.slice(-24).map((h, i) => (
              <div key={i} title={`${h.label}: ${fmtBytes(h.bytes)} on ${fmtDate(h.t / 1000)}`}
                className="flex-1 rounded-t bg-gradient-to-t from-emerald-500/40 to-cyan-300" style={{ height: `${Math.max(6, (h.bytes / maxHist) * 100)}%` }} />
            ))}
          </div>
        </Card>

        <Card>
          <div className="mb-3 text-sm font-semibold text-slate-300">Activity log</div>
          <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1 font-mono text-xs">
            {logs.length === 0 && <div className="text-slate-500">Nothing yet.</div>}
            {logs.slice(0, 30).map((l) => (
              <div key={l.id} className="flex gap-2">
                <span className="shrink-0 text-slate-500">{new Date(l.time).toLocaleTimeString()}</span>
                <span className={l.level === 'success' ? 'text-emerald-300' : l.level === 'warn' ? 'text-amber-300' : l.level === 'error' ? 'text-rose-300' : 'text-slate-300'}>{l.message}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
