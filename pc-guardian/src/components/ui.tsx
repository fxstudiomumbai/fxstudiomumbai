import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils/cn';

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-2xl border border-white/10 bg-slate-900/70 p-5 shadow-xl shadow-black/20 backdrop-blur', className)}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

type Variant = 'primary' | 'danger' | 'ghost' | 'subtle';

export function Button({
  variant = 'subtle', className, loading, children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  const styles: Record<Variant, string> = {
    primary: 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-900 hover:brightness-110 shadow-lg shadow-emerald-500/20',
    danger: 'bg-rose-500/90 text-white hover:bg-rose-500',
    ghost: 'text-slate-300 hover:bg-white/5',
    subtle: 'bg-white/10 text-slate-100 hover:bg-white/15',
  };
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
        styles[variant], className,
      )}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn('h-4 w-4 animate-spin', className)} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

type Tone = 'green' | 'amber' | 'red' | 'blue' | 'slate' | 'violet';
export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  const tones: Record<Tone, string> = {
    green: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30',
    amber: 'bg-amber-400/15 text-amber-300 ring-amber-400/30',
    red: 'bg-rose-400/15 text-rose-300 ring-rose-400/30',
    blue: 'bg-cyan-400/15 text-cyan-300 ring-cyan-400/30',
    violet: 'bg-violet-400/15 text-violet-300 ring-violet-400/30',
    slate: 'bg-white/10 text-slate-300 ring-white/10',
  };
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tones[tone])}>{children}</span>;
}

export function Bar({ pct, tone = 'green', className }: { pct: number; tone?: Tone; className?: string }) {
  const colors: Record<Tone, string> = {
    green: 'from-emerald-400 to-cyan-400', amber: 'from-amber-300 to-orange-400', red: 'from-rose-400 to-red-500',
    blue: 'from-cyan-400 to-sky-500', slate: 'from-slate-400 to-slate-500', violet: 'from-violet-400 to-fuchsia-400',
  };
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-white/10', className)}>
      <div className={cn('h-full rounded-full bg-gradient-to-r transition-all duration-500', colors[tone])} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

export function Check({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      className="h-4 w-4 cursor-pointer rounded border-white/20 bg-slate-800 accent-emerald-400 disabled:cursor-not-allowed disabled:opacity-30"
    />
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex items-center gap-3 text-left" role="switch" aria-checked={checked}>
      <span className={cn('relative h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-emerald-400' : 'bg-white/15')}>
        <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </span>
      <span className="text-sm text-slate-200">{label}</span>
    </button>
  );
}

export function Empty({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 py-14 text-center">
      <div className="text-4xl">{icon}</div>
      <div className="mt-3 font-semibold text-white">{title}</div>
      <div className="mt-1 max-w-sm text-sm text-slate-400">{text}</div>
    </div>
  );
}

export const inputCls =
  'w-full rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20';
