import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { initSchema } from './server/db.ts';
import { seedDatabaseIfEmpty } from './server/seed.ts';
import { registerRoutes } from './server/routes.ts';

async function startServer(): Promise<void> {
  initSchema();
  seedDatabaseIfEmpty();

  const app = express();
  app.set('trust proxy', 1);

  // Security headers compatible with embedded preview iframes
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Explicit CORS check without wildcard credentials
  const allowedOrigins = new Set<string>(
    [process.env.APP_URL, process.env.FRONTEND_URL, 'http://localhost:3000', 'http://127.0.0.1:3000']
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().replace(/\/$/, '')),
  );

  app.use((req, res, next) => {
    const origin = req.get('Origin');
    const hostOrigin = req.get('Host') ? `${req.protocol}://${req.get('Host')}` : '';
    if (origin && (allowedOrigins.has(origin) || origin === hostOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  registerRoutes(app);

  // Return JSON 404 for unknown /api routes rather than falling through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Never leak stack traces on malformed JSON or unhandled errors
  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err?.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      if (err) {
        res.status(err.status || 500).json({ error: 'Unexpected server error.' });
        return;
      }
      next();
    },
  );

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.use((_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(500).send('Application build missing. Run npm run build.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`StockPilot server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start StockPilot server:', err);
  process.exit(1);
});
