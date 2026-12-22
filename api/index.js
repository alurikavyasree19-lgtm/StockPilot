// Tracked Vercel Serverless Function entry point (pure ESM JavaScript).
// Wraps the bundled Express API created by `npm run build:api` into dist-api/index.js.

export const config = {
  maxDuration: 30,
  api: {
    bodyParser: false,
  },
};

// Static import hints so Vercel's file tracer bundles native better-sqlite3 prebuilds.
if (process.env.STOCKPILOT_TRACE_ONLY === '1') {
  import('better-sqlite3/linux-x64');
  import('better-sqlite3/linux-arm64');
}

let cachedHandler = null;

async function loadHandler() {
  if (cachedHandler) return cachedHandler;
  const mod = await import('../dist-api/index.js');
  cachedHandler = mod.default;
  return cachedHandler;
}

export default async function handler(req, res) {
  try {
    const fn = await loadHandler();
    return fn(req, res);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('StockPilot Vercel API failed:', detail);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: 'Backend API failed to start on Vercel.',
          detail,
        }),
      );
    }
  }
}
