import express from 'express';
import helmet from 'helmet';
import { initSchema } from './db.ts';
import { seedDatabaseIfEmpty } from './seed.ts';
import { registerRoutes } from './routes.ts';

let initialized = false;

function ensureDatabaseReady(): void {
  if (initialized) return;
  initSchema();
  seedDatabaseIfEmpty();
  initialized = true;
}

export function createApiApp(): express.Express {
  ensureDatabaseReady();

  const app = express();
  app.set('trust proxy', 1);

  const isStrictSecurity =
    Boolean(process.env.VERCEL) || process.env.STRICT_SECURITY_HEADERS === 'true';
  const isProdRuntime = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

  // Enforce strict CSP, frameguard, and HSTS on standalone/Vercel deploys while remaining preview-iframe compatible in AI Studio.
  app.use(
    helmet({
      contentSecurityPolicy: isStrictSecurity
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: ["'self'", 'data:', 'blob:'],
              connectSrc: ["'self'"],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
            },
          }
        : false,
      frameguard: isStrictSecurity ? { action: 'deny' } : false,
      hsts: isStrictSecurity ? { maxAge: 31536000, includeSubDomains: true } : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );

  // Health check endpoint (no auth, no secrets) to verify Vercel/Node deployment status
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      runtime: process.env.VERCEL ? 'vercel' : 'node',
      dbReady: initialized,
      strictSecurityHeaders: isStrictSecurity,
      sessionSecretConfigured: Boolean(
        process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16,
      ),
      aiConfigured: Boolean(
        (process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '').trim() &&
          (process.env.GEMINI_API_KEY || '').trim() !== 'MY_GEMINI_API_KEY',
      ),
    });
  });

  // Explicit CORS check without wildcard credentials
  const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined;
  const vercelProdOrigin = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : undefined;

  const allowedOrigins = new Set<string>(
    [
      process.env.APP_URL,
      process.env.FRONTEND_URL,
      vercelOrigin,
      vercelProdOrigin,
      ...(!isProdRuntime ? ['http://localhost:3000', 'http://127.0.0.1:3000'] : []),
    ]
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

  return app;
}
