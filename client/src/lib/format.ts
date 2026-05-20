import { format, formatDistanceToNow } from 'date-fns';

export function timeAgo(d: string | Date | undefined | null): string {
  if (!d) return '—';
  try { return formatDistanceToNow(new Date(d), { addSuffix: true }); } catch { return '—'; }
}

export function formatTime(d: string | Date | undefined | null): string {
  if (!d) return '—';
  try { return format(new Date(d), 'MMM d, HH:mm:ss'); } catch { return '—'; }
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0; let v = bytes;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${u[i]}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
}
