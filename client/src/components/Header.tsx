import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, LogOut } from 'lucide-react';
import { clearAuth, getStoredUser } from '../lib/auth';
import { releaseAll } from '../lib/yjs';
import type { User } from '../lib/types';
import { initials } from '../lib/format';

export default function Header({ children }: { children?: React.ReactNode }) {
  const nav = useNavigate();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => { setUser(getStoredUser()); }, []);

  function logout() {
    releaseAll();
    clearAuth();
    nav('/login', { replace: true });
  }

  return (
    <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-4">
        <Link to="/documents" className="flex items-center gap-2 font-bold">
          <FileText className="h-5 w-5 text-brand-500" /> CoDraft
        </Link>
        {children}
      </div>
      <div className="flex items-center gap-3">
        {user && (
          <div className="flex items-center gap-2 text-sm">
            <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-white"
              style={{ backgroundColor: user.color || '#6366f1' }}>
              {initials(user.full_name || user.email)}
            </span>
            <span className="hidden md:inline">{user.full_name || user.email}</span>
          </div>
        )}
        <button onClick={logout} className="btn-secondary" title="Sign out">
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
