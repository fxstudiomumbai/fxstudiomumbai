import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context';
import type { AdvancedAction, JunkCat } from '../types';
import { fmtBytes } from '../utils/format';
import { Badge, Bar, Button, Card, Check, PageHeader, Spinner } from './ui';

export default function Cleaner() {
  const { api, settings, log, addFreed, refreshStatus, status } = useApp();
  const [junk, setJunk] = useState<JunkCat[] | null>(null);
  const [adv, setAdv] = useState<AdvancedAction[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [advBusy, setAdvBusy] = useState('');

  const load = useCallback(async () => {
    setJunk(null);
    try {
      const j = await api.junk();
      setJunk(j);
      setSel(new Set(j.filter((x) => x.risk === 'safe' && x.size > 0).map((x) => x.id)));
      setAdv(await api.advanced());
    } catch (e) {
      log('error', `Junk scan failed: ${(e as Error).message}`);
      setJunk([]);
    }
  }, [api, log]);

  useEffect(() => { load(); }, [load]);

  const total = junk?.reduce((a, b) => a + b.size, 0) ?? 0;
  const selected = junk?.filter((j) => sel.has(j.id)) ?? [];
  const selBytes = selected.reduce((a, b) => a + b.size, 0);
  const max = Math.max(1, ...(junk?.map((j) => j.size) ?? [1]));

  const clean = async () => {
    if (settings.dryRun) {
      log('info', `[dry-run] would clean ${selected.length} categories (${fmtBytes(selBytes)})`);
      return;
    }
    setBusy(true);
    try {
      const r = await api.clean([...sel]);
      addFreed(r.freed, 'junk cleanup');
      log('success', `Junk cleanup freed ${fmtBytes(r.freed)}`);
      await load();
      refreshStatus();
    } catch (e) {
      log('error', `Cleanup failed: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  const runAdv = async (a: AdvancedAction) => {
    if (settings.dryRun) return log('info', `[dry-run] would run "${a.label}"`);
    if (!window.confirm(`${a.label}\n\n${a.description}\n\nContinue?`)) return;
    setAdvBusy(a.id);
    try {
      const r = await api.runAdvanced(a.id);
      if (r.freed > 0) addFreed(r.freed, a.label);
      log('success', `${a.label}: ${r.message}${r.freed ? ` – freed ${fmtBytes(r.freed)}` : ''}`);
      setAdv(await api.advanced());
      refreshStatus();
    } catch (e) {
      log('error', `${a.label}: ${(e as Error).message}`);
    }
    setAdvBusy('');
  };

  return (
    <div>
      <PageHeader
        title="Junk cleaner"
        subtitle="Remove temporary files, caches and leftovers. Files that are in use are skipped automatically."
        actions={<Button variant="ghost" onClick={load}>↻ Rescan</Button>}
      />

      <Card className="mb-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm text-slate-400">Reclaimable space</div>
            <div className="text-3xl font-bold text-emerald-300">{junk ? fmtBytes(total) : '…'}</div>
            {status && junk && <div className="text-xs text-slate-500">That is {((total / status.total) * 100).toFixed(1)}% of {status.drive}</div>}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-400">{fmtBytes(selBytes)} selected</span>
            <Button variant="primary" loading={busy} disabled={!sel.size || selBytes === 0} onClick={clean}>
              {settings.dryRun ? 'Simulate clean' : '🧹 Clean selected'}
            </Button>
          </div>
        </div>

        {!junk ? (
          <div className="flex items-center justify-center gap-2 py-10 text-slate-400"><Spinner /> Scanning temp folders and caches…</div>
        ) : (
          <div className="space-y-2">
            {junk.map((j) => (
              <label key={j.id} className="flex cursor-pointer items-center gap-3 rounded-xl bg-white/5 p-3 hover:bg-white/[0.08]">
                <Check checked={sel.has(j.id)} disabled={j.size === 0}
                  onChange={(v) => { const n = new Set(sel); if (v) n.add(j.id); else n.delete(j.id); setSel(n); }} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold text-white">
                    {j.label}
                    <Badge tone={j.risk === 'safe' ? 'green' : 'amber'}>{j.risk === 'safe' ? 'Safe' : 'Review'}</Badge>
                  </div>
                  <div className="text-xs text-slate-400">{j.description} · {j.files.toLocaleString()} files</div>
                  <Bar pct={(j.size / max) * 100} tone={j.risk === 'safe' ? 'green' : 'amber'} className="mt-1.5 !h-1" />
                </div>
                <div className="w-24 text-right font-semibold tabular-nums text-white">{fmtBytes(j.size)}</div>
              </label>
            ))}
          </div>
        )}
      </Card>

      {adv.length > 0 && (
        <Card>
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-200">🛠 Advanced space savers <Badge tone="red">Admin</Badge></div>
          <p className="mb-3 text-xs text-slate-400">These change system settings. The agent must be started from an elevated (Administrator) terminal.</p>
          <div className="space-y-2">
            {adv.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/5 p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{a.label}</div>
                  <div className="text-xs text-slate-400">{a.description}</div>
                </div>
                {a.estimate > 0 && <Badge tone="green">≈ {fmtBytes(a.estimate)}</Badge>}
                <Button loading={advBusy === a.id} onClick={() => runAdv(a)}>Run</Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
