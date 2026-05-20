import { useEffect, useState } from 'react';
import type { WebsocketProvider } from 'y-websocket';
import { initials } from '../lib/format';

interface PresenceUser {
  clientID: number;
  id?: string;
  name: string;
  color: string;
}

// Lists every connected user by reading the awareness map of the provider.
// Updates live as people join/leave/move their cursors.
export default function PresenceList({ provider }: { provider: WebsocketProvider }) {
  const [users, setUsers] = useState<PresenceUser[]>([]);

  useEffect(() => {
    const update = () => {
      const out: PresenceUser[] = [];
      provider.awareness.getStates().forEach((state: any, clientID: number) => {
        const u = state?.user;
        if (!u?.name) return;
        out.push({ clientID, id: u.id, name: u.name, color: u.color ?? '#6366f1' });
      });
      // De-duplicate by user id (same user in two tabs counts once).
      const seen = new Set<string>();
      const unique = out.filter((u) => {
        const key = u.id ?? String(u.clientID);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setUsers(unique);
    };
    provider.awareness.on('change', update);
    update();
    return () => provider.awareness.off('change', update);
  }, [provider]);

  return (
    <div className="flex -space-x-2">
      {users.slice(0, 6).map((u) => (
        <span key={u.clientID}
          title={u.name}
          className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white dark:border-slate-900"
          style={{ backgroundColor: u.color }}>
          {initials(u.name)}
        </span>
      ))}
      {users.length > 6 && (
        <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-500 text-xs font-semibold text-white dark:border-slate-900">
          +{users.length - 6}
        </span>
      )}
    </div>
  );
}
