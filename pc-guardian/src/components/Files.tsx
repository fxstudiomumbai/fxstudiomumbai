import { useMemo, useState } from 'react';
import { useApp } from '../context';
import type { DupGroup, FileItem, FolderItem } from '../types';
import { dirName, extOf, fileName, fmtBytes, fmtDate, MB } from '../utils/format';
import { Badge, Bar, Button, Card, Check, Empty, inputCls, PageHeader } from './ui';

type Mode = 'large' | 'folders' | 'dups';

const typeMap: Record<string, string> = {
  iso: 'Disk images', vhdx: 'Virtual disks', vdi: 'Virtual disks', vmdk: 'Virtual disks',
  mp4: 'Video', mov: 'Video', mkv: 'Video', avi: 'Video',
  zip: 'Archives', '7z': 'Archives', rar: 'Archives', tar: 'Archives', cab: 'Archives',
  exe: 'Installers', msi: 'Installers', tmp: 'Temp', dmp: 'Temp', log: 'Logs',
  wav: 'Audio', mp3: 'Audio', csv: 'Data', db: 'Data', bin: 'Data', sys: 'System',
};

export default function Files() {
  const { api, settings, setSettings, log, addFreed, refreshStatus } = useApp();
  const [mode, setMode] = useState<Mode>('large');
  const [path, setPath] = useState(settings.scanPath);
  const [minMB, setMinMB] = useState(settings.minFileMB);
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<FileItem[] | null>(null);
  const [folders, setFolders] = useState<FolderItem[] | null>(null);
  const [dups, setDups] = useState<DupGroup[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [meta, setMeta] = useState('');
  const [filter, setFilter] = useState('All');

  const scan = async (p = path) => {
    setBusy(true);
    setSel(new Set());
    setSettings({ ...settings, scanPath: p, minFileMB: minMB });
    try {
      if (mode === 'large') {
        const r = await api.largeFiles(p, minMB, 100);
        setFiles(r.files);
        setMeta(`Scanned ${r.scanned.toLocaleString()} files in ${r.seconds}s`);
        log('info', `Large-file scan of ${p}: ${r.files.length} files ≥ ${minMB} MB`);
      } else if (mode === 'folders') {
        const r = await api.folders(p);
        setFolders(r);
        setMeta(`${r.length} items in ${p}`);
      } else {
        const r = await api.duplicates(p, Math.max(1, minMB / 10));
        setDups(r);
        setMeta(`${r.length} duplicate groups`);
        log('info', `Duplicate scan of ${p}: ${r.length} groups`);
      }
    } catch (e) {
      log('error', `Scan failed: ${(e as Error).message}`);
      setMeta(`Error: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  const sizeOf = (p: string): number =>
    files?.find((f) => f.path === p)?.size ?? folders?.find((f) => f.path === p)?.size ??
    dups?.find((g) => g.files.includes(p))?.size ?? 0;

  const selBytes = [...sel].reduce((a, p) => a + sizeOf(p), 0);

  const del = async () => {
    const paths = [...sel];
    if (settings.dryRun) {
      log('info', `[dry-run] would delete ${paths.length} item(s), ${fmtBytes(selBytes)}`);
      setSel(new Set());
      return;
    }
    if (!window.confirm(`Delete ${paths.length} item(s) (${fmtBytes(selBytes)})?\nLive mode moves individual files to Trash after terminal approval.`)) return;
    setBusy(true);
    try {
      const r = await api.deleteFiles(paths);
      log('success', `Deleted ${r.deleted} item(s), freed ${fmtBytes(r.freed)}`);
      r.failed.forEach((f) => log('warn', `Could not delete (protected or in use): ${f}`));
      if (r.freed > 0) addFreed(r.freed, 'files');
      const gone = new Set(paths.filter((x) => !r.failed.includes(x)));
      setFiles((x) => x && x.filter((f) => !gone.has(f.path)));
      setFolders((x) => x && x.filter((f) => !gone.has(f.path)));
      setDups((x) => x && x.map((g) => ({ ...g, files: g.files.filter((f) => !gone.has(f)) })).filter((g) => g.files.length > 1));
      setSel(new Set());
      refreshStatus();
    } catch (e) {
      log('error', `Delete failed: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  const toggle = (p: string, v: boolean) => {
    const n = new Set(sel);
    if (v) n.add(p); else n.delete(p);
    setSel(n);
  };

  const categories = useMemo(() => {
    const m = new Map<string, number>();
    files?.forEach((f) => {
      const c = typeMap[extOf(f.path)] ?? 'Other';
      m.set(c, (m.get(c) ?? 0) + f.size);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [files]);

  const shownFiles = files?.filter((f) => filter === 'All' || (typeMap[extOf(f.path)] ?? 'Other') === filter);
  const maxFile = Math.max(1, ...(files?.map((f) => f.size) ?? [1]));
  const maxFolder = Math.max(1, ...(folders?.map((f) => f.size) ?? [1]));
  const dupWaste = dups?.reduce((a, g) => a + g.size * (g.files.length - 1), 0) ?? 0;

  const selectDupExtras = () => {
    const n = new Set<string>();
    dups?.forEach((g) => g.files.slice(1).forEach((f) => n.add(f)));
    setSel(n);
  };

  const hasResults = mode === 'large' ? files : mode === 'folders' ? folders : dups;

  return (
    <div>
      <PageHeader
        title="Disk space hunter"
        subtitle="Find the files, folders and duplicates that are eating your drive."
        actions={
          <div className="flex rounded-xl bg-white/5 p-1">
            {([['large', 'Large files'], ['folders', 'Folder sizes'], ['dups', 'Duplicates']] as const).map(([k, l]) => (
              <button key={k} onClick={() => { setMode(k); setSel(new Set()); setMeta(''); }}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${mode === k ? 'bg-white/15 text-white' : 'text-slate-400'}`}>{l}</button>
            ))}
          </div>
        }
      />

      <Card className="mb-4 !p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs text-slate-400">Folder to scan</label>
            <input className={inputCls} value={path} onChange={(e) => setPath(e.target.value)} placeholder="~/Downloads" />
          </div>
          {mode !== 'folders' && (
            <div className="w-44">
              <label className="mb-1 block text-xs text-slate-400">Minimum size: {minMB >= 1024 ? `${(minMB / 1024).toFixed(1)} GB` : `${minMB} MB`}</label>
              <input type="range" min={10} max={2000} step={10} value={minMB} onChange={(e) => setMinMB(+e.target.value)} className="w-full accent-emerald-400" />
            </div>
          )}
          <Button variant="primary" loading={busy} onClick={() => scan()}>🔍 Scan</Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {['~', '~/Downloads', '~/Documents', '~/Videos'].map((s) => (
            <button key={s} onClick={() => setPath(s)} className="rounded-full bg-white/5 px-2.5 py-1 text-slate-400 hover:bg-white/10 hover:text-white">{s}</button>
          ))}
        </div>
      </Card>

      {!hasResults && !busy && (
        <Empty icon={mode === 'dups' ? '👯' : mode === 'folders' ? '🗂️' : '🐘'} title="Ready to scan"
          text="Pick a folder and press Scan. Scans are read-only – nothing is deleted until you select files and confirm." />
      )}
      {busy && !hasResults && <div className="py-16 text-center text-slate-400">Scanning… large drives can take a minute.</div>}

      {hasResults && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="text-sm text-slate-400">{meta}</span>
            {mode === 'dups' && dups && dups.length > 0 && (
              <>
                <Badge tone="amber">{fmtBytes(dupWaste)} wasted</Badge>
                <Button onClick={selectDupExtras}>Select all but first copy</Button>
              </>
            )}
            <div className="ml-auto flex items-center gap-3">
              {sel.size > 0 && <span className="text-sm text-slate-300">{sel.size} selected · {fmtBytes(selBytes)}</span>}
              <Button variant="danger" disabled={!sel.size} loading={busy} onClick={del}>{settings.dryRun ? 'Simulate delete' : '🗑 Delete selected'}</Button>
            </div>
          </div>

          {mode === 'large' && files && (
            <>
              <div className="mb-3 flex flex-wrap gap-2">
                {['All', ...categories.map((c) => c[0])].map((c) => (
                  <button key={c} onClick={() => setFilter(c)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${filter === c ? 'bg-emerald-400 text-slate-900' : 'bg-white/10 text-slate-300 hover:bg-white/15'}`}>
                    {c}{c !== 'All' && ` · ${fmtBytes(categories.find((x) => x[0] === c)?.[1] ?? 0)}`}
                  </button>
                ))}
              </div>
              <Card className="!p-0">
                {shownFiles?.length === 0 && <Empty icon="🎉" title="Nothing that big" text="No files above the minimum size. Lower the threshold to dig deeper." />}
                {shownFiles?.map((f) => (
                  <div key={f.path} className={`flex items-center gap-3 border-b border-white/5 px-4 py-3 last:border-0 ${sel.has(f.path) ? 'bg-emerald-400/5' : ''}`}>
                    <Check checked={sel.has(f.path)} onChange={(v) => toggle(f.path, v)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-white">{fileName(f.path)}</span>
                        <Badge tone="violet">{typeMap[extOf(f.path)] ?? extOf(f.path)}</Badge>
                      </div>
                      <div className="truncate text-xs text-slate-500">{dirName(f.path)} · modified {fmtDate(f.modified)}</div>
                      <Bar pct={(f.size / maxFile) * 100} tone="amber" className="mt-1.5 !h-1" />
                    </div>
                    <div className="w-24 shrink-0 text-right font-semibold tabular-nums text-amber-200">{fmtBytes(f.size)}</div>
                  </div>
                ))}
              </Card>
            </>
          )}

          {mode === 'folders' && folders && (
            <Card className="!p-0">
              {folders.map((f) => (
                <div key={f.path} className={`flex items-center gap-3 border-b border-white/5 px-4 py-3 last:border-0 ${sel.has(f.path) ? 'bg-emerald-400/5' : ''}`}>
                  <Check checked={sel.has(f.path)} onChange={(v) => toggle(f.path, v)} />
                  <div className="min-w-0 flex-1">
                    <button className="truncate text-left font-medium text-white hover:text-emerald-300" title="Drill into this folder"
                      onClick={() => { setPath(f.path); scan(f.path); }}>
                      📁 {f.path}
                    </button>
                    <div className="text-xs text-slate-500">{f.files.toLocaleString()} file(s)</div>
                    <Bar pct={(f.size / maxFolder) * 100} tone="blue" className="mt-1.5 !h-1" />
                  </div>
                  <div className="w-24 shrink-0 text-right font-semibold tabular-nums text-cyan-200">{fmtBytes(f.size)}</div>
                </div>
              ))}
              <div className="px-4 py-3 text-xs text-slate-500">Tip: click a folder name to drill down. System folders are protected from deletion by the agent.</div>
            </Card>
          )}

          {mode === 'dups' && dups && (
            dups.length === 0 ? <Empty icon="✨" title="No duplicates found" text="Great – no identical files above the size limit." /> :
            <div className="space-y-3">
              {dups.map((g) => (
                <Card key={g.id} className="!p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-sm font-semibold text-white">{g.files.length} identical copies · {fmtBytes(g.size)} each</div>
                    <Badge tone="amber">{fmtBytes(g.size * (g.files.length - 1))} reclaimable</Badge>
                  </div>
                  {g.files.map((f, i) => (
                    <label key={f} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/5">
                      <Check checked={sel.has(f)} onChange={(v) => toggle(f, v)} />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-300">{f}</span>
                      {i === 0 && <Badge tone="green">suggested keep</Badge>}
                    </label>
                  ))}
                </Card>
              ))}
            </div>
          )}
          <div className="mt-3 text-xs text-slate-500">Selection total uses sizes from the last scan · {Math.round(selBytes / MB)} MB selected</div>
        </>
      )}
    </div>
  );
}
