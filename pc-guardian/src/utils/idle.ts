import type { Proc, Settings } from '../types';

export function isProtected(p: Proc, s: Settings): boolean {
  return p.protected || s.protectedExtra.map((x) => x.toLowerCase()).includes(p.name.toLowerCase());
}

/** A process is a "closable idle" candidate when nobody is looking at it and it is doing nothing. */
export function isIdleCandidate(p: Proc, s: Settings): boolean {
  return (
    !isProtected(p, s) &&
    !p.foreground &&
    !p.hasWindow &&
    p.cpu <= s.cpuIdleThreshold &&
    p.memMB >= s.minMemMB
  );
}

export function idleReason(p: Proc, s: Settings): string {
  if (p.protected) return 'System-critical';
  if (isProtected(p, s)) return 'On your protected list';
  if (p.foreground) return 'In the foreground';
  if (p.hasWindow) return 'Has an open window';
  if (p.cpu > s.cpuIdleThreshold) return 'Active (CPU)';
  if (p.memMB < s.minMemMB) return 'Tiny footprint';
  return 'Idle in background';
}
