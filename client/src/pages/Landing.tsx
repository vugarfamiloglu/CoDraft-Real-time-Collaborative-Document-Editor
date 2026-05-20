import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Cloud, FileText, GitBranch, MessageSquare, Sparkles, Users, WifiOff } from 'lucide-react';
import { isLoggedIn } from '../lib/auth';

export default function Landing() {
  const nav = useNavigate();
  useEffect(() => { if (isLoggedIn()) nav('/documents', { replace: true }); }, [nav]);

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100">
      <header className="container mx-auto flex items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2 text-xl font-bold">
          <FileText className="h-6 w-6 text-brand-400" /> CoDraft
        </div>
        <nav className="flex items-center gap-3">
          <Link to="/login" className="btn-ghost text-slate-200 hover:text-white">Sign in</Link>
          <Link to="/register" className="btn-primary">Get started</Link>
        </nav>
      </header>

      <section className="container mx-auto px-6 pb-16 pt-12 text-center">
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight md:text-6xl">
          A document editor that <span className="bg-gradient-to-r from-brand-400 to-cyan-300 bg-clip-text text-transparent">never gets in the way</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-300">
          Real-time co-editing with CRDT-grade conflict resolution. Live cursors, threaded comments,
          version history, and an offline mode that just works. Self-hosted, open-source, no AI.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <Link to="/register" className="btn-primary text-base">Start writing</Link>
          <a href="https://yjs.dev" className="btn-secondary text-base">Built on Yjs</a>
        </div>
      </section>

      <section className="container mx-auto grid gap-6 px-6 pb-20 md:grid-cols-3">
        <Feature icon={<Users className="h-6 w-6" />} title="Real-time co-editing"
          desc="Watch your teammates' cursors move as they type. Every edit merges cleanly thanks to CRDT semantics." />
        <Feature icon={<WifiOff className="h-6 w-6" />} title="Offline mode"
          desc="Lose your connection? Keep writing. Your edits sync the moment you're back online." />
        <Feature icon={<MessageSquare className="h-6 w-6" />} title="Threaded comments"
          desc="Highlight any passage, leave a comment, reply, resolve. Anchors survive concurrent edits." />
        <Feature icon={<GitBranch className="h-6 w-6" />} title="Version history"
          desc="Periodic snapshots plus manual checkpoints. Restore any past state with one click." />
        <Feature icon={<Cloud className="h-6 w-6" />} title="Self-hosted"
          desc="Run it on your own server. Your documents stay in your SQLite file, nowhere else." />
        <Feature icon={<Sparkles className="h-6 w-6" />} title="Zero AI"
          desc="Nothing reads your text. Nothing calls home. Just engineering." />
      </section>

      <footer className="border-t border-slate-800 py-8 text-center text-sm text-slate-500">
        CoDraft · MIT license · Yjs + TipTap + React + Node
      </footer>
    </main>
  );
}

function Feature({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 backdrop-blur">
      <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-brand-500/10 text-brand-400">
        {icon}
      </div>
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      <p className="mt-2 text-sm text-slate-400">{desc}</p>
    </div>
  );
}
