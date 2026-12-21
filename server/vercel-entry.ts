import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './app.ts';

let appInstance: ReturnType<typeof createApiApp> | null = null;
let initError: Error | null = null;

function getApp() {
  if (appInstance) return appInstance;
  if (initError) throw initError;
  try {
    appInstance = createApiApp();
    return appInstance;
  } catch (err) {
    initError = err instanceof Error ? err : new Error(String(err));
    throw initError;
  }
}

function normalizeApiUrl(req: IncomingMessage): void {
  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, 'http://localhost');

  // Case 1: Vercel rewrite passed original path via ?__path=...
  const rewrittenPath = parsed.searchParams.get('__path');
  if (rewrittenPath !== null) {
    parsed.searchParams.delete('__path');
    const cleanPath = rewrittenPath.replace(/^\/+/, '');
    const qs = parsed.searchParams.toString();
    req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
    return;
  }

  // Case 2: Vercel forwarded original URI header
  const forwardedUri =
    (typeof req.headers['x-forwarded-uri'] === 'string' && req.headers['x-forwarded-uri']) ||
    (typeof req.headers['x-original-url'] === 'string' && req.headers['x-original-url']) ||
    '';

  if (forwardedUri.startsWith('/api')) {
    req.url = forwardedUri;
    return;
  }

  // Case 3: Direct /api/index or stripped /auth/login
  if (parsed.pathname === '/api/index' || parsed.pathname === '/api/index/') {
    const qs = parsed.searchParams.toString();
    req.url = `/api/health${qs ? `?${qs}` : ''}`;
    return;
  }

  if (!parsed.pathname.startsWith('/api')) {
    req.url = `/api${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
  }
}

export const config = {
  maxDuration: 30,
  api: {
    bodyParser: false,
  },
};

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  try {
    normalizeApiUrl(req);
    const app = getApp();
    app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Server initialization error';
    console.error('StockPilot Vercel API error:', message);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: 'Backend API failed to initialize on Vercel.',
        detail: message,
      }),
    );
  }
}
