import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isLoggedIn } from '../lib/auth';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return;
    }
    setReady(true);
  }, [navigate]);

  if (!ready) {
    return <div className="flex h-screen items-center justify-center text-slate-500">Loading...</div>;
  }
  return <>{children}</>;
}
