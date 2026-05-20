import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { authRouter } from './routes/auth.js';
import { documentsRouter } from './routes/documents.js';
import { commentsRouter } from './routes/comments.js';
import { versionsRouter } from './routes/versions.js';
import { attachYjsWebSocket } from './ws/server.js';
import { startSnapshotWorker, stopSnapshotWorker } from './ws/docRoom.js';

const app = express();

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || config.allowedOrigins.includes(origin)) cb(null, true);
    else cb(new Error(`origin ${origin} not allowed`));
  },
  credentials: true,
}));
app.use(express.json({ limit: '2mb' }));

app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', at: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/documents', documentsRouter);
app.use('/api', commentsRouter);
app.use('/api', versionsRouter);

app.use((err: any, _req: any, res: any, _next: any) => {
  console.error('[api] unhandled', err);
  res.status(500).json({ error: err?.message ?? 'internal error' });
});

const server = http.createServer(app);
attachYjsWebSocket(server);
startSnapshotWorker();

server.listen(config.port, () => {
  console.log(`[server] HTTP  listening on http://localhost:${config.port}`);
  console.log(`[server] WS    listening on ws://localhost:${config.port}/yjs/:documentId`);
});

const shutdown = () => {
  console.log('[server] shutting down...');
  stopSnapshotWorker();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
