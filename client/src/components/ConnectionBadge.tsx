import { useEffect, useState } from 'react';
import type { WebsocketProvider } from 'y-websocket';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import clsx from 'clsx';

type Status = 'connected' | 'connecting' | 'disconnected';

// Reflects the y-websocket provider's connection state — the user always knows
// whether their edits are flowing to the server or just queued locally.
export default function ConnectionBadge({ provider }: { provider: WebsocketProvider }) {
  const [status, setStatus] = useState<Status>('connecting');
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    const onStatus = ({ status: s }: { status: 'connected' | 'connecting' | 'disconnected' }) =>
      setStatus(s);
    const onSync = (isSynced: boolean) => setSynced(isSynced);
    provider.on('status', onStatus);
    provider.on('sync', onSync);
    // Initialize from current state.
    setStatus(provider.wsconnected ? 'connected' : 'connecting');
    setSynced(provider.synced);
    return () => {
      provider.off('status', onStatus);
      provider.off('sync', onSync);
    };
  }, [provider]);

  const cfg: Record<Status, { label: string; icon: React.ReactNode; cls: string }> = {
    connected:    { label: synced ? 'Live' : 'Syncing...', icon: <Cloud className="h-3.5 w-3.5" />,
                    cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
    connecting:   { label: 'Reconnecting', icon: <RefreshCw className="h-3.5 w-3.5 animate-spin" />,
                    cls: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
    disconnected: { label: 'Offline', icon: <CloudOff className="h-3.5 w-3.5" />,
                    cls: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  };
  const c = cfg[status];

  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', c.cls)}>
      {c.icon}{c.label}
    </span>
  );
}
