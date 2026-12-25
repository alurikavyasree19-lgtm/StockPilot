import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import {
  clearSessionCookie,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  signAuthToken,
} from './auth.ts';
import type { AuthenticatedRequest } from './auth.ts';
import { db, hashPassword, logAudit, uploadsDir, verifyPassword } from './db.ts';
import { createRateLimiter } from './rateLimit.ts';
import { generateProductCopy, generateRestockInsights } from './ai.ts';

class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const VALID_CATEGORIES = [
  'Audio & Tech',
  'Kitchen & Brew',
  'Workspace',
  'Carry & Travel',
  'Lighting',
  'Drinkware & Home',
];

const ALLOWED_ORDER_TRANSITIONS: Record<string, string[]> = {
  placed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/images/') || trimmed.startsWith('/api/uploads/')) {
    return trimmed;
  }
  throw new HttpError(400, 'Invalid image path. Upload an image file or select a catalog asset.');
}

function validateImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.byteLength < 12) return false;
  if (ext === 'png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (ext === 'jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function parseIntId(raw: string, label: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new HttpError(400, `Invalid ${label}.`);
  }
  return n;
}

function safeJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function getClientIp(req: Request): string {
  const forwarded = req.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const raw = req.ip || req.socket?.remoteAddress || 'Unknown';
  return raw.replace(/^::ffff:/, '').slice(0, 64);
}

function parseDeviceLabel(userAgent: string): string {
  const ua = userAgent || '';
  if (!ua.trim()) return 'Unknown device';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
  else if (/curl/i.test(ua)) browser = 'curl';
  else if (/node|undici/i.test(ua)) browser = 'Node client';

  let os = 'Unknown OS';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} on ${os}`.slice(0, 80);
}

export function registerRoutes(app: Express): void {
  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 15,
    keyPrefix: 'login',
    message: 'Too many login attempts. Please wait a few minutes before trying again.',
  });

  const securityLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 25,
    keyPrefix: 'security',
    useUserKey: true,
    message: 'Too many security requests. Please wait a few minutes before trying again.',
  });

  const aiLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    keyPrefix: 'ai',
    useUserKey: true,
    message: 'AI rate limit reached. Please wait a few minutes or enter the text manually.',
  });

  // --- Health ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // --- Auth ---
  app.post('/api/auth/login', loginLimiter, (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT id, name, email, password_hash, role, active, token_version FROM users WHERE email = ?')
      .get(email) as
      | {
          id: number;
          name: string;
          email: string;
          password_hash: string;
          role: 'admin' | 'staff';
          active: number;
          token_version: number;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!row.active) {
      res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
      return;
    }

    const ipAddress = getClientIp(req);
    const userAgent = (req.get('User-Agent') || '').slice(0, 240);
    const deviceLabel = parseDeviceLabel(userAgent);
    const now = new Date().toISOString();

    const seenBefore = db
      .prepare(
        'SELECT id FROM login_alerts WHERE user_id = ? AND device_label = ? AND ip_address = ? LIMIT 1',
      )
      .get(row.id, deviceLabel, ipAddress) as { id: number } | undefined;

    const isNewDevice = seenBefore ? 0 : 1;
    const alertInfo = db
      .prepare(
        `INSERT INTO login_alerts (user_id, ip_address, device_label, user_agent, is_new_device, acknowledged, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(row.id, ipAddress, deviceLabel, userAgent, isNewDevice, now);

    if (isNewDevice) {
      logAudit(
        row.id,
        row.name,
        'login_new_device',
        'user',
        row.id,
        `New device login: ${deviceLabel} from ${ipAddress}`,
      );
    }

    const token = signAuthToken({
      id: row.id,
      role: row.role,
      tokenVersion: row.token_version ?? 0,
    });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
      },
      loginAlert: {
        id: Number(alertInfo.lastInsertRowid),
        deviceLabel,
        ipAddress,
        isNewDevice,
        createdAt: now,
      },
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const u = req.user!;
    res.json({
      user: {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        active: u.active,
      },
    });
  });

  // --- Account Security & Login Alerts (Self-scoped) ---
  app.get('/api/security/alerts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const alerts = db
      .prepare(
        `SELECT id, ip_address as ipAddress, device_label as deviceLabel,
                is_new_device as isNewDevice, acknowledged, created_at as createdAt
         FROM login_alerts
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 25`,
      )
      .all(userId);

    const unackRow = db
      .prepare('SELECT COUNT(*) as count FROM login_alerts WHERE user_id = ? AND acknowledged = 0')
      .get(userId) as { count: number };

    res.json({
      alerts,
      unacknowledgedCount: Number(unackRow?.count ?? 0),
    });
  });

  app.post(
    '/api/security/alerts/:id/acknowledge',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const alertId = parseIntId(String(req.params.id), 'alert ID');
        const info = db
          .prepare('UPDATE login_alerts SET acknowledged = 1 WHERE id = ? AND user_id = ?')
          .run(alertId, req.user!.id);

        if (info.changes === 0) {
          res.status(404).json({ error: 'Login alert not found.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        const statusCode =
          err instanceof HttpError ? err.statusCode : 400;
        res.status(statusCode).json({ error: err instanceof Error ? err.message : 'Invalid request.' });
      }
    },
  );

  app.post(
    '/api/security/alerts/acknowledge-all',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      db.prepare('UPDATE login_alerts SET acknowledged = 1 WHERE user_id = ? AND acknowledged = 0').run(
        req.user!.id,
      );
      res.json({ ok: true });
    },
  );

  app.post(
    '/api/security/logout-all-devices',
    requireAuth,
    securityLimiter,
    (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;
      const updated = db.transaction(() => {
        db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(userId);
        return db
          .prepare('SELECT id, role, token_version FROM users WHERE id = ?')
          .get(userId) as { id: number; role: 'admin' | 'staff'; token_version: number };
      })();

      logAudit(
        userId,
        req.user!.name,
        'sessions_revoked',
        'user',
        userId,
        'Signed out all other devices via Account Security',
      );

      const newToken = signAuthToken({
        id: updated.id,
        role: updated.role,
        tokenVersion: updated.token_version,
      });
      setSessionCookie(req, res, newToken);

      res.json({ ok: true, token: newToken });
    },
  );

  app.post(
    '/api/security/secure-account',
    requireAuth,
    securityLimiter,
    (req: AuthenticatedRequest, res: Response) => {
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (!currentPassword || !newPassword) {
        res.status(400).json({ error: 'Current password and new password are required.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters long.' });
        return;
      }
      if (newPassword === currentPassword) {
        res.status(400).json({ error: 'New password must be different from your current password.' });
        return;
      }

      const userId = req.user!.id;
      const row = db
        .prepare('SELECT id, role, password_hash FROM users WHERE id = ?')
        .get(userId) as { id: number; role: 'admin' | 'staff'; password_hash: string } | undefined;

      if (!row || !verifyPassword(currentPassword, row.password_hash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }

      const updated = db.transaction(() => {
        db.prepare(
          'UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?',
        ).run(hashPassword(newPassword), userId);
        db.prepare('UPDATE login_alerts SET acknowledged = 1 WHERE user_id = ?').run(userId);
        return db
          .prepare('SELECT id, role, token_version FROM users WHERE id = ?')
          .get(userId) as { id: number; role: 'admin' | 'staff'; token_version: number };
      })();

      logAudit(
        userId,
        req.user!.name,
        'password_changed_sessions_revoked',
        'user',
        userId,
        'Changed password and revoked all other sessions via Account Security',
      );

      const newToken = signAuthToken({
        id: updated.id,
        role: updated.role,
        tokenVersion: updated.token_version,
      });
      setSessionCookie(req, res, newToken);

      res.json({ ok: true, token: newToken });
    },
  );

  // --- Staff Management (Admin Only) ---
  app.get('/api/staff', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    let staff = db
      .prepare(
        'SELECT id, name, email, role, active, created_at as createdAt FROM users ORDER BY created_at DESC',
      )
      .all() as Array<{
      id: number;
      name: string;
      email: string;
      role: 'admin' | 'staff';
      active: number;
      createdAt: string;
    }>;

    if (search) {
      staff = staff.filter(
        (m) =>
          m.name.toLowerCase().includes(search) ||
          m.email.toLowerCase().includes(search) ||
          m.role.toLowerCase().includes(search),
      );
    }

    res.json({ staff });
  });

  app.post('/api/staff', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role === 'admin' ? 'admin' : req.body?.role === 'staff' ? 'staff' : '';

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (!role) {
      res.status(400).json({ error: 'Role must be either admin or staff.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const createdAt = new Date().toISOString();
    const info = db
      .prepare(
        'INSERT INTO users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)',
      )
      .run(name, email, hashPassword(password), role, createdAt);

    const newId = Number(info.lastInsertRowid);
    logAudit(
      req.user!.id,
      req.user!.name,
      'staff_created',
      'user',
      newId,
      `Created ${role} account for ${email}`,
    );

    res.status(201).json({
      member: {
        id: newId,
        name,
        email,
        role,
        active: 1,
        createdAt,
      },
    });
  });

  const handleUpdateStaff = (req: AuthenticatedRequest, res: Response): void => {
    try {
      const targetId = parseIntId(req.params.id, 'staff id');
      const target = db
        .prepare(
          'SELECT id, name, email, role, active, created_at as createdAt FROM users WHERE id = ?',
        )
        .get(targetId) as
        | {
            id: number;
            name: string;
            email: string;
            role: 'admin' | 'staff';
            active: number;
            createdAt: string;
          }
        | undefined;

      if (!target) {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }

      const nextActive =
        typeof req.body?.active === 'boolean' ? (req.body.active ? 1 : 0) : target.active;
      const nextRole =
        req.body?.role === 'admin' || req.body?.role === 'staff' ? req.body.role : target.role;
      const nextName =
        typeof req.body?.name === 'string' && req.body.name.trim().length >= 2
          ? req.body.name.trim()
          : target.name;
      const nextEmail =
        typeof req.body?.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email.trim())
          ? req.body.email.trim().toLowerCase()
          : target.email;

      const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      if (newPassword && newPassword.length < 8) {
        res.status(400).json({ error: 'Temporary password must be at least 8 characters.' });
        return;
      }

      if (nextEmail !== target.email) {
        const dup = db
          .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
          .get(nextEmail, targetId);
        if (dup) {
          res.status(409).json({ error: 'Another account already uses this email.' });
          return;
        }
      }

      if (req.user?.id === targetId && (nextActive === 0 || nextRole !== 'admin')) {
        res.status(400).json({ error: 'You cannot deactivate or demote your own admin account.' });
        return;
      }

      if (newPassword) {
        db.prepare(
          'UPDATE users SET name = ?, email = ?, role = ?, active = ?, password_hash = ? WHERE id = ?',
        ).run(nextName, nextEmail, nextRole, nextActive, hashPassword(newPassword), targetId);
      } else {
        db.prepare('UPDATE users SET name = ?, email = ?, role = ?, active = ? WHERE id = ?').run(
          nextName,
          nextEmail,
          nextRole,
          nextActive,
          targetId,
        );
      }

      logAudit(
        req.user!.id,
        req.user!.name,
        'staff_updated',
        'user',
        targetId,
        `Updated ${nextEmail} (role=${nextRole}, active=${nextActive}${newPassword ? ', password reset' : ''})`,
      );

      res.json({
        member: {
          ...target,
          name: nextName,
          email: nextEmail,
          role: nextRole,
          active: nextActive,
        },
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to update team member.' });
    }
  };

  app.put('/api/staff/:id', requireAuth, requireAdmin, handleUpdateStaff);
  app.patch('/api/staff/:id', requireAuth, requireAdmin, handleUpdateStaff);
  app.patch('/api/staff/:id/status', requireAuth, requireAdmin, handleUpdateStaff);

  // --- Image Upload & Safe Serving (Magic-byte checked, max 5 MB) ---
  app.post('/api/upload', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Upload must be a PNG, JPEG, or WebP image.' });
      return;
    }

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buf = Buffer.from(match[2], 'base64');
    if (buf.byteLength === 0 || buf.byteLength > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Image file must be under 5 MB.' });
      return;
    }

    if (!validateImageMagicBytes(buf, ext)) {
      res.status(400).json({ error: 'Image file content does not match a valid PNG, JPEG, or WebP file.' });
      return;
    }

    const fileName = `${crypto.randomUUID()}.${ext}`;
    const dest = path.resolve(uploadsDir, fileName);
    if (!dest.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(dest, buf);
    res.status(201).json({ url: `/api/uploads/${fileName}` });
  });

  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid file name.' });
      return;
    }

    const resolved = path.resolve(uploadsDir, filename);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }

    const ext = path.extname(filename).toLowerCase();
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  // --- Products ---
  app.get('/api/products', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const stockLevel = typeof req.query.stockLevel === 'string' ? req.query.stockLevel : 'all';
    const minPrice =
      req.query.minPrice !== undefined && req.query.minPrice !== ''
        ? Number(req.query.minPrice)
        : null;
    const maxPrice =
      req.query.maxPrice !== undefined && req.query.maxPrice !== ''
        ? Number(req.query.maxPrice)
        : null;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'name_asc';

    const productRows = db
      .prepare(
        `SELECT id, name, sku, category, short_description as shortDescription, description,
                tags, seo_keywords as seoKeywords, price_cents as priceCents,
                low_stock_limit as lowStockLimit, image_url as imageUrl, archived,
                created_at as createdAt, updated_at as updatedAt
         FROM products`,
      )
      .all() as Array<{
      id: number;
      name: string;
      sku: string;
      category: string;
      shortDescription: string;
      description: string;
      tags: string;
      seoKeywords: string;
      priceCents: number;
      lowStockLimit: number;
      imageUrl: string;
      archived: number;
      createdAt: string;
      updatedAt: string;
    }>;

    const variantRows = db
      .prepare(
        `SELECT id, product_id as productId, name, sku, price_cents as priceCents, stock, archived
         FROM variants
         ORDER BY id ASC`,
      )
      .all() as Array<{
      id: number;
      productId: number;
      name: string;
      sku: string;
      priceCents: number | null;
      stock: number;
      archived: number;
    }>;

    const variantsByProduct = new Map<number, typeof variantRows>();
    for (const v of variantRows) {
      const list = variantsByProduct.get(v.productId) || [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }

    let items = productRows.map((p) => {
      const allVars = variantsByProduct.get(p.id) || [];
      const activeVars = p.archived ? allVars : allVars.filter((v) => !v.archived);
      const totalStock = activeVars.reduce((sum, v) => sum + v.stock, 0);
      const tags = safeJsonArray<string>(p.tags);
      const seoKeywords = safeJsonArray<string>(p.seoKeywords);
      const stockStatus = p.archived
        ? 'archived'
        : totalStock === 0
          ? 'out_of_stock'
          : totalStock <= p.lowStockLimit
            ? 'low_stock'
            : 'in_stock';

      return {
        ...p,
        tags,
        seoKeywords,
        variants: activeVars.map((v) => ({
          ...v,
          effectivePriceCents: v.priceCents ?? p.priceCents,
        })),
        totalStock,
        stockStatus,
      };
    });

    if (stockLevel === 'archived') {
      items = items.filter((p) => p.archived === 1);
    } else {
      items = items.filter((p) => p.archived === 0);
      if (stockLevel === 'in_stock') items = items.filter((p) => p.stockStatus === 'in_stock');
      if (stockLevel === 'low_stock') items = items.filter((p) => p.stockStatus === 'low_stock');
      if (stockLevel === 'out_of_stock') items = items.filter((p) => p.stockStatus === 'out_of_stock');
    }

    if (category && category !== 'all') {
      items = items.filter((p) => p.category === category);
    }

    if (search) {
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search) ||
          p.category.toLowerCase().includes(search) ||
          p.tags.some((t) => t.toLowerCase().includes(search)) ||
          p.variants.some(
            (v) => v.sku.toLowerCase().includes(search) || v.name.toLowerCase().includes(search),
          ),
      );
    }

    if (minPrice !== null && Number.isFinite(minPrice)) {
      items = items.filter((p) => p.priceCents >= Math.round(minPrice * 100));
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      items = items.filter((p) => p.priceCents <= Math.round(maxPrice * 100));
    }

    items.sort((a, b) => {
      switch (sort) {
        case 'name_desc':
          return b.name.localeCompare(a.name);
        case 'price_asc':
          return a.priceCents - b.priceCents;
        case 'price_desc':
          return b.priceCents - a.priceCents;
        case 'stock_asc':
          return a.totalStock - b.totalStock;
        case 'stock_desc':
          return b.totalStock - a.totalStock;
        case 'newest':
          return b.createdAt.localeCompare(a.createdAt);
        case 'name_asc':
        default:
          return a.name.localeCompare(b.name);
      }
    });

    res.json({
      products: items,
      categories: VALID_CATEGORIES,
    });
  });

  app.get('/api/products/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = parseIntId(req.params.id, 'product id');
      const product = db
        .prepare(
          `SELECT id, name, sku, category, short_description as shortDescription, description,
                  tags, seo_keywords as seoKeywords, price_cents as priceCents,
                  low_stock_limit as lowStockLimit, image_url as imageUrl, archived,
                  created_at as createdAt, updated_at as updatedAt
           FROM products WHERE id = ?`,
        )
        .get(id) as
        | {
            id: number;
            name: string;
            sku: string;
            category: string;
            shortDescription: string;
            description: string;
            tags: string;
            seoKeywords: string;
            priceCents: number;
            lowStockLimit: number;
            imageUrl: string;
            archived: number;
            createdAt: string;
            updatedAt: string;
          }
        | undefined;

      if (!product) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }

      const variants = db
        .prepare(
          `SELECT id, product_id as productId, name, sku, price_cents as priceCents, stock, archived
           FROM variants WHERE product_id = ? AND archived = 0 ORDER BY id ASC`,
        )
        .all(id);

      const movements = db
        .prepare(
          `SELECT m.id, m.delta, m.previous_stock as previousStock, m.new_stock as newStock,
                  m.reason, m.note, m.user_name as userName, m.created_at as createdAt,
                  v.name as variantName, v.sku as sku
           FROM stock_movements m
           JOIN variants v ON v.id = m.variant_id
           WHERE m.product_id = ?
           ORDER BY m.created_at DESC, m.id DESC
           LIMIT 30`,
        )
        .all(id);

      res.json({
        product: {
          ...product,
          tags: safeJsonArray<string>(product.tags),
          seoKeywords: safeJsonArray<string>(product.seoKeywords),
          variants,
        },
        movements,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to load product.' });
    }
  });

  app.post('/api/products', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim().toUpperCase() : '';
      const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
      const shortDescription =
        typeof req.body?.shortDescription === 'string' ? req.body.shortDescription.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const priceCents = Number(req.body?.priceCents);
      const lowStockLimit = Number(req.body?.lowStockLimit ?? 10);
      const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
      const rawTags = Array.isArray(req.body?.tags) ? req.body.tags : [];
      const tags = rawTags
        .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t: string) => t.trim().toLowerCase())
        .slice(0, 10);
      const rawSeo = Array.isArray(req.body?.seoKeywords) ? req.body.seoKeywords : [];
      const seoKeywords = rawSeo
        .filter((k: unknown): k is string => typeof k === 'string' && k.trim().length > 0)
        .map((k: string) => k.trim().toLowerCase())
        .slice(0, 10);

      const rawVariants = Array.isArray(req.body?.variants) ? req.body.variants : [];

      if (name.length < 2 || name.length > 140) {
        throw new HttpError(400, 'Product name must be between 2 and 140 characters.');
      }
      if (!/^[A-Z0-9-]{2,32}$/.test(sku)) {
        throw new HttpError(400, 'SKU must be 2-32 uppercase letters, numbers, or hyphens.');
      }
      if (!category) {
        throw new HttpError(400, 'Category is required.');
      }
      if (!Number.isInteger(priceCents) || priceCents < 0) {
        throw new HttpError(400, 'Price must be a valid non-negative amount.');
      }
      if (!Number.isInteger(lowStockLimit) || lowStockLimit < 0) {
        throw new HttpError(400, 'Low-stock limit must be a non-negative integer.');
      }
      if (rawVariants.length === 0) {
        throw new HttpError(400, 'At least one product variant is required.');
      }

      const cleanVariants: Array<{
        name: string;
        sku: string;
        priceCents: number | null;
        stock: number;
      }> = [];
      const seenSkus = new Set<string>();

      for (const v of rawVariants) {
        const vName = typeof v?.name === 'string' ? v.name.trim() : '';
        const vSku = typeof v?.sku === 'string' ? v.sku.trim().toUpperCase() : '';
        const vStock = Number(v?.stock ?? 0);
        const vPrice =
          v?.priceCents === null || v?.priceCents === undefined || v?.priceCents === ''
            ? null
            : Number(v.priceCents);

        if (!vName) throw new HttpError(400, 'Every variant requires a name.');
        if (!/^[A-Z0-9-]{2,40}$/.test(vSku)) {
          throw new HttpError(
            400,
            `Variant SKU "${vSku}" must be 2-40 alphanumeric/hyphen characters.`,
          );
        }
        if (seenSkus.has(vSku)) {
          throw new HttpError(400, `Duplicate variant SKU "${vSku}" in form.`);
        }
        seenSkus.add(vSku);
        if (!Number.isInteger(vStock) || vStock < 0) {
          throw new HttpError(400, `Stock for "${vName}" must be a non-negative integer.`);
        }
        if (vPrice !== null && (!Number.isInteger(vPrice) || vPrice < 0)) {
          throw new HttpError(400, `Price override for "${vName}" must be non-negative.`);
        }
        cleanVariants.push({ name: vName, sku: vSku, priceCents: vPrice, stock: vStock });
      }

      const now = new Date().toISOString();
      const createdId = db.transaction(() => {
        const dupProduct = db.prepare('SELECT id FROM products WHERE sku = ?').get(sku);
        if (dupProduct) {
          throw new HttpError(409, `A product with SKU "${sku}" already exists.`);
        }

        const pRes = db
          .prepare(
            `INSERT INTO products (name, sku, category, short_description, description, tags, seo_keywords, price_cents, low_stock_limit, image_url, archived, created_by, updated_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
          )
          .run(
            name,
            sku,
            category,
            shortDescription,
            description,
            JSON.stringify(tags),
            JSON.stringify(seoKeywords),
            priceCents,
            lowStockLimit,
            imageUrl,
            req.user!.id,
            req.user!.id,
            now,
            now,
          );
        const productId = Number(pRes.lastInsertRowid);

        const insVar = db.prepare(
          `INSERT INTO variants (product_id, name, sku, price_cents, stock, archived, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?)`,
        );
        const insMove = db.prepare(
          `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
           VALUES (?, ?, ?, 0, ?, 'initial_stock', 'Product created with initial inventory', NULL, ?, ?, ?)`,
        );

        for (const v of cleanVariants) {
          const dupVar = db.prepare('SELECT id FROM variants WHERE sku = ?').get(v.sku);
          if (dupVar) {
            throw new HttpError(409, `Variant SKU "${v.sku}" is already in use.`);
          }
          const vRes = insVar.run(productId, v.name, v.sku, v.priceCents, v.stock, now);
          const variantId = Number(vRes.lastInsertRowid);
          if (v.stock > 0 && req.user) {
            insMove.run(productId, variantId, v.stock, v.stock, req.user.id, req.user.name, now);
          }
        }

        logAudit(
          req.user!.id,
          req.user!.name,
          'product_created',
          'product',
          productId,
          `Created ${sku} (${name})`,
        );

        return productId;
      })();

      res.status(201).json({ id: createdId });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to create product.' });
    }
  });

  app.put('/api/products/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const productId = parseIntId(req.params.id, 'product id');
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim().toUpperCase() : '';
      const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
      const shortDescription =
        typeof req.body?.shortDescription === 'string' ? req.body.shortDescription.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const priceCents = Number(req.body?.priceCents);
      const lowStockLimit = Number(req.body?.lowStockLimit ?? 10);
      const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
      const archived = req.body?.archived ? 1 : 0;
      const rawTags = Array.isArray(req.body?.tags) ? req.body.tags : [];
      const tags = rawTags
        .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t: string) => t.trim().toLowerCase())
        .slice(0, 10);
      const rawSeo = Array.isArray(req.body?.seoKeywords) ? req.body.seoKeywords : [];
      const seoKeywords = rawSeo
        .filter((k: unknown): k is string => typeof k === 'string' && k.trim().length > 0)
        .map((k: string) => k.trim().toLowerCase())
        .slice(0, 10);
      const rawVariants = Array.isArray(req.body?.variants) ? req.body.variants : [];

      if (name.length < 2 || name.length > 140) {
        throw new HttpError(400, 'Product name must be between 2 and 140 characters.');
      }
      if (!/^[A-Z0-9-]{2,32}$/.test(sku)) {
        throw new HttpError(400, 'SKU must be 2-32 uppercase letters, numbers, or hyphens.');
      }
      if (!category) throw new HttpError(400, 'Category is required.');
      if (!Number.isInteger(priceCents) || priceCents < 0) {
        throw new HttpError(400, 'Price must be non-negative.');
      }
      if (!Number.isInteger(lowStockLimit) || lowStockLimit < 0) {
        throw new HttpError(400, 'Low-stock limit must be non-negative.');
      }
      if (rawVariants.length === 0) {
        throw new HttpError(400, 'At least one variant is required.');
      }

      const now = new Date().toISOString();

      db.transaction(() => {
        const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
        if (!existing) throw new HttpError(404, 'Product not found.');

        const dupSku = db
          .prepare('SELECT id FROM products WHERE sku = ? AND id != ?')
          .get(sku, productId);
        if (dupSku) throw new HttpError(409, `SKU "${sku}" belongs to another product.`);

        db.prepare(
          `UPDATE products
           SET name = ?, sku = ?, category = ?, short_description = ?, description = ?, tags = ?, seo_keywords = ?,
               price_cents = ?, low_stock_limit = ?, image_url = ?, archived = ?, updated_by = ?, updated_at = ?
           WHERE id = ?`,
        ).run(
          name,
          sku,
          category,
          shortDescription,
          description,
          JSON.stringify(tags),
          JSON.stringify(seoKeywords),
          priceCents,
          lowStockLimit,
          imageUrl,
          archived,
          req.user!.id,
          now,
          productId,
        );

        const existingVariants = db
          .prepare('SELECT id, stock FROM variants WHERE product_id = ? AND archived = 0')
          .all(productId) as Array<{ id: number; stock: number }>;
        const existingMap = new Map(existingVariants.map((v) => [v.id, v]));
        const keptIds = new Set<number>();

        for (const v of rawVariants) {
          const vId = typeof v?.id === 'number' && v.id > 0 ? v.id : null;
          const vName = typeof v?.name === 'string' ? v.name.trim() : '';
          const vSku = typeof v?.sku === 'string' ? v.sku.trim().toUpperCase() : '';
          const vStock = Number(v?.stock ?? 0);
          const vPrice =
            v?.priceCents === null || v?.priceCents === undefined || v?.priceCents === ''
              ? null
              : Number(v.priceCents);

          if (!vName) throw new HttpError(400, 'Every variant requires a name.');
          if (!/^[A-Z0-9-]{2,40}$/.test(vSku)) {
            throw new HttpError(400, `Variant SKU "${vSku}" is invalid.`);
          }
          if (!Number.isInteger(vStock) || vStock < 0) {
            throw new HttpError(400, `Stock for "${vName}" must be non-negative.`);
          }
          if (vPrice !== null && (!Number.isInteger(vPrice) || vPrice < 0)) {
            throw new HttpError(400, `Price for "${vName}" must be non-negative.`);
          }

          if (vId && existingMap.has(vId)) {
            const dupVar = db
              .prepare('SELECT id FROM variants WHERE sku = ? AND id != ?')
              .get(vSku, vId);
            if (dupVar) throw new HttpError(409, `Variant SKU "${vSku}" is already in use.`);

            const prevStock = existingMap.get(vId)!.stock;
            db.prepare(
              'UPDATE variants SET name = ?, sku = ?, price_cents = ?, stock = ? WHERE id = ?',
            ).run(vName, vSku, vPrice, vStock, vId);
            keptIds.add(vId);

            if (vStock !== prevStock && req.user) {
              db.prepare(
                `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
                 VALUES (?, ?, ?, ?, ?, 'manual_adjustment', 'Updated from product editor', NULL, ?, ?, ?)`,
              ).run(
                productId,
                vId,
                vStock - prevStock,
                prevStock,
                vStock,
                req.user.id,
                req.user.name,
                now,
              );
            }
          } else {
            const dupVar = db.prepare('SELECT id FROM variants WHERE sku = ?').get(vSku);
            if (dupVar) throw new HttpError(409, `Variant SKU "${vSku}" is already in use.`);

            const ins = db
              .prepare(
                `INSERT INTO variants (product_id, name, sku, price_cents, stock, archived, created_at)
                 VALUES (?, ?, ?, ?, ?, 0, ?)`,
              )
              .run(productId, vName, vSku, vPrice, vStock, now);
            const newVarId = Number(ins.lastInsertRowid);
            keptIds.add(newVarId);

            if (vStock > 0 && req.user) {
              db.prepare(
                `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
                 VALUES (?, ?, ?, 0, ?, 'initial_stock', 'New variant added', NULL, ?, ?, ?)`,
              ).run(productId, newVarId, vStock, vStock, req.user.id, req.user.name, now);
            }
          }
        }

        for (const oldVar of existingVariants) {
          if (!keptIds.has(oldVar.id)) {
            const orderRef = db
              .prepare('SELECT COUNT(*) as cnt FROM order_items WHERE variant_id = ?')
              .get(oldVar.id) as { cnt: number };
            if (orderRef.cnt > 0) {
              db.prepare('UPDATE variants SET archived = 1 WHERE id = ?').run(oldVar.id);
            } else {
              db.prepare('DELETE FROM stock_movements WHERE variant_id = ?').run(oldVar.id);
              db.prepare('DELETE FROM variants WHERE id = ?').run(oldVar.id);
            }
          }
        }

        logAudit(
          req.user!.id,
          req.user!.name,
          'product_updated',
          'product',
          productId,
          `Updated ${sku} (${name})`,
        );
      })();

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to update product.' });
    }
  });

  app.patch(
    '/api/products/:id/archive',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const productId = parseIntId(req.params.id, 'product id');
        const archiveFlag = req.body?.archived === false ? 0 : 1;
        const now = new Date().toISOString();

        const product = db
          .prepare('SELECT id, name, sku FROM products WHERE id = ?')
          .get(productId) as { id: number; name: string; sku: string } | undefined;
        if (!product) {
          res.status(404).json({ error: 'Product not found.' });
          return;
        }

        db.transaction(() => {
          db.prepare('UPDATE products SET archived = ?, updated_by = ?, updated_at = ? WHERE id = ?').run(
            archiveFlag,
            req.user!.id,
            now,
            productId,
          );
          db.prepare('UPDATE variants SET archived = ? WHERE product_id = ?').run(
            archiveFlag,
            productId,
          );
          logAudit(
            req.user!.id,
            req.user!.name,
            archiveFlag ? 'product_archived' : 'product_restored',
            'product',
            productId,
            `${archiveFlag ? 'Archived' : 'Restored'} ${product.sku}`,
          );
        })();

        res.json({
          archived: Boolean(archiveFlag),
          message: archiveFlag
            ? `"${product.name}" was archived.`
            : `"${product.name}" was restored to active catalog.`,
        });
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(500).json({ error: 'Failed to archive product.' });
      }
    },
  );

  app.delete('/api/products/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const productId = parseIntId(req.params.id, 'product id');
      const result = db.transaction(() => {
        const product = db
          .prepare('SELECT id, name, sku, archived FROM products WHERE id = ?')
          .get(productId) as { id: number; name: string; sku: string; archived: number } | undefined;

        if (!product) {
          throw new HttpError(404, 'Product not found.');
        }

        const pastOrders = db
          .prepare('SELECT COUNT(*) as cnt FROM order_items WHERE product_id = ?')
          .get(productId) as { cnt: number };

        if (pastOrders.cnt > 0) {
          const now = new Date().toISOString();
          db.prepare('UPDATE products SET archived = 1, updated_by = ?, updated_at = ? WHERE id = ?').run(
            req.user!.id,
            now,
            productId,
          );
          db.prepare('UPDATE variants SET archived = 1 WHERE product_id = ?').run(productId);
          logAudit(
            req.user!.id,
            req.user!.name,
            'product_archived',
            'product',
            productId,
            `Archived ${product.sku} instead of deleting (${pastOrders.cnt} order lines)`,
          );
          return {
            archived: true,
            deleted: false,
            message: `"${product.name}" has ${pastOrders.cnt} past order line(s) and was archived instead of deleted.`,
          };
        }

        db.prepare('DELETE FROM stock_movements WHERE product_id = ?').run(productId);
        db.prepare('DELETE FROM variants WHERE product_id = ?').run(productId);
        db.prepare('DELETE FROM products WHERE id = ?').run(productId);
        logAudit(
          req.user!.id,
          req.user!.name,
          'product_deleted',
          'product',
          productId,
          `Permanently deleted ${product.sku}`,
        );
        return {
          archived: false,
          deleted: true,
          message: `"${product.name}" was permanently deleted.`,
        };
      })();

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to remove product.' });
    }
  });

  // --- Stock History & Inventory Adjustments ---
  const handleGetMovements = (req: AuthenticatedRequest, res: Response): void => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const reason = typeof req.query.reason === 'string' ? req.query.reason.trim() : '';

    let rows = db
      .prepare(
        `SELECT m.id, m.product_id as productId, m.variant_id as variantId,
                p.name as productName, v.name as variantName, v.sku as sku,
                m.delta, m.previous_stock as previousStock, m.new_stock as newStock,
                m.reason, m.note, m.reference_order_id as referenceOrderId,
                o.order_number as orderNumber, m.user_name as userName, m.created_at as createdAt
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         JOIN variants v ON v.id = m.variant_id
         LEFT JOIN orders o ON o.id = m.reference_order_id
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 300`,
      )
      .all() as Array<{
      id: number;
      productId: number;
      variantId: number;
      productName: string;
      variantName: string;
      sku: string;
      delta: number;
      previousStock: number;
      newStock: number;
      reason: string;
      note: string;
      referenceOrderId: number | null;
      orderNumber: string | null;
      userName: string;
      createdAt: string;
    }>;

    if (reason && reason !== 'all') {
      rows = rows.filter((r) => r.reason === reason);
    }

    if (search) {
      rows = rows.filter(
        (r) =>
          r.productName.toLowerCase().includes(search) ||
          r.variantName.toLowerCase().includes(search) ||
          r.sku.toLowerCase().includes(search) ||
          r.userName.toLowerCase().includes(search) ||
          r.note.toLowerCase().includes(search) ||
          (r.orderNumber && r.orderNumber.toLowerCase().includes(search)),
      );
    }

    res.json({ movements: rows });
  };

  const handleAdjustStock = (req: AuthenticatedRequest, res: Response, forcePositive = false): void => {
    try {
      const variantId = Number(req.body?.variantId);
      const delta = Number(req.body?.delta);
      const reason =
        forcePositive || req.body?.reason === 'restock_received'
          ? 'restock_received'
          : 'manual_adjustment';
      const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

      if (!Number.isInteger(variantId) || variantId <= 0) {
        throw new HttpError(400, 'Please select a valid product variant.');
      }
      if (!Number.isInteger(delta) || delta === 0) {
        throw new HttpError(400, 'Adjustment quantity must be a non-zero whole number.');
      }
      if (forcePositive && delta < 0) {
        throw new HttpError(400, 'Stock-in quantity must be positive.');
      }
      if (note.length < 2) {
        throw new HttpError(400, 'Please include a brief note explaining this stock change.');
      }

      const result = db
        .transaction(() => {
          const variant = db
            .prepare(
              `SELECT v.id, v.product_id as productId, v.stock, v.archived, p.archived as productArchived, p.name as productName, v.name as variantName
               FROM variants v JOIN products p ON p.id = v.product_id
               WHERE v.id = ?`,
            )
            .get(variantId) as
            | {
                id: number;
                productId: number;
                stock: number;
                archived: number;
                productArchived: number;
                productName: string;
                variantName: string;
              }
            | undefined;

          if (!variant) {
            throw new HttpError(404, 'Variant not found.');
          }
          if (variant.archived || variant.productArchived) {
            throw new HttpError(400, 'Cannot adjust stock on an archived product.');
          }

          const newStock = variant.stock + delta;
          if (newStock < 0) {
            throw new HttpError(
              400,
              `Cannot deduct ${Math.abs(delta)} units when only ${variant.stock} are in stock.`,
            );
          }

          const now = new Date().toISOString();
          db.prepare('UPDATE variants SET stock = ? WHERE id = ?').run(newStock, variantId);
          db.prepare(
            `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
          ).run(
            variant.productId,
            variantId,
            delta,
            variant.stock,
            newStock,
            reason,
            note,
            req.user!.id,
            req.user!.name,
            now,
          );

          return {
            variantId,
            previousStock: variant.stock,
            newStock,
          };
        })
        .immediate();

      res.status(201).json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to adjust stock.' });
    }
  };

  app.get('/api/stock/movements', requireAuth, handleGetMovements);
  app.get('/api/inventory/history', requireAuth, handleGetMovements);
  app.post('/api/stock/adjust', requireAuth, (req, res) => handleAdjustStock(req, res, false));
  app.post('/api/inventory/adjust', requireAuth, (req, res) => handleAdjustStock(req, res, false));
  app.post('/api/inventory/stock-in', requireAuth, (req, res) => handleAdjustStock(req, res, true));

  // --- Orders ---
  app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let orders = db
      .prepare(
        `SELECT o.id, o.order_number as orderNumber, o.customer_name as customerName,
                o.customer_email as customerEmail, o.customer_phone as customerPhone,
                o.shipping_address as shippingAddress,
                o.status, o.total_cents as totalCents, o.placed_at as placedAt,
                o.packed_at as packedAt, o.shipped_at as shippedAt,
                o.delivered_at as deliveredAt, o.cancelled_at as cancelledAt,
                u.name as createdByName,
                (SELECT COALESCE(SUM(quantity), 0) FROM order_items WHERE order_id = o.id) as itemCount
         FROM orders o
         LEFT JOIN users u ON u.id = o.created_by
         ORDER BY o.placed_at DESC, o.id DESC`,
      )
      .all() as Array<{
      id: number;
      orderNumber: string;
      customerName: string;
      customerEmail: string;
      customerPhone: string;
      shippingAddress: string;
      status: string;
      totalCents: number;
      placedAt: string;
      packedAt: string | null;
      shippedAt: string | null;
      deliveredAt: string | null;
      cancelledAt: string | null;
      createdByName: string | null;
      itemCount: number;
    }>;

    if (status && status !== 'all') {
      orders = orders.filter((o) => o.status === status);
    }

    if (search) {
      orders = orders.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(search) ||
          o.customerName.toLowerCase().includes(search) ||
          o.customerEmail.toLowerCase().includes(search) ||
          o.customerPhone.toLowerCase().includes(search),
      );
    }

    res.json({ orders });
  });

  app.get('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const orderId = parseIntId(req.params.id, 'order id');
      const order = db
        .prepare(
          `SELECT o.id, o.order_number as orderNumber, o.customer_name as customerName,
                  o.customer_email as customerEmail, o.customer_phone as customerPhone,
                  o.shipping_address as shippingAddress,
                  o.notes, o.status, o.status_history as statusHistory,
                  o.total_cents as totalCents, o.placed_at as placedAt,
                  o.packed_at as packedAt, o.shipped_at as shippedAt,
                  o.delivered_at as deliveredAt, o.cancelled_at as cancelledAt,
                  o.updated_at as updatedAt, u.name as createdByName
           FROM orders o
           LEFT JOIN users u ON u.id = o.created_by
           WHERE o.id = ?`,
        )
        .get(orderId) as (Record<string, unknown> & { statusHistory?: string }) | undefined;

      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const items = db
        .prepare(
          `SELECT id, product_id as productId, variant_id as variantId,
                  product_name as productName, variant_name as variantName,
                  sku, quantity, unit_price_cents as unitPriceCents
           FROM order_items WHERE order_id = ?`,
        )
        .all(orderId);

      const movements = db
        .prepare(
          `SELECT m.id, m.delta, m.previous_stock as previousStock, m.new_stock as newStock,
                  m.reason, m.note, m.user_name as userName, m.created_at as createdAt,
                  v.sku as sku, v.name as variantName
           FROM stock_movements m
           JOIN variants v ON v.id = m.variant_id
           WHERE m.reference_order_id = ?
           ORDER BY m.id ASC`,
        )
        .all(orderId);

      res.json({
        order: {
          ...order,
          statusHistory: safeJsonArray(order.statusHistory),
        },
        items,
        movements,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to load order details.' });
    }
  });

  app.post('/api/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const customerName =
        typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
      const customerEmail =
        typeof req.body?.customerEmail === 'string' ? req.body.customerEmail.trim() : '';
      const customerPhone =
        typeof req.body?.customerPhone === 'string' ? req.body.customerPhone.trim() : '';
      const shippingAddress =
        typeof req.body?.shippingAddress === 'string' ? req.body.shippingAddress.trim() : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

      if (customerName.length < 2) {
        throw new HttpError(400, 'Customer name is required.');
      }
      if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
        throw new HttpError(400, 'Customer email address is invalid.');
      }
      if (rawItems.length === 0) {
        throw new HttpError(400, 'Add at least one item to place an order.');
      }

      const qtyByVariant = new Map<number, number>();
      for (const item of rawItems) {
        const variantId = Number(item?.variantId);
        const quantity = Number(item?.quantity);
        if (!Number.isInteger(variantId) || variantId <= 0) {
          throw new HttpError(400, 'Invalid product variant in order.');
        }
        if (!Number.isInteger(quantity) || quantity <= 0) {
          throw new HttpError(400, 'Order item quantity must be at least 1.');
        }
        qtyByVariant.set(variantId, (qtyByVariant.get(variantId) || 0) + quantity);
      }

      const created = db
        .transaction(() => {
          const now = new Date().toISOString();
          const lastOrder = db
            .prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM orders')
            .get() as { maxId: number };
          const orderNumber = `SP-${String(1001 + lastOrder.maxId).padStart(4, '0')}`;

          let totalCents = 0;
          const preparedLines: Array<{
            productId: number;
            variantId: number;
            productName: string;
            variantName: string;
            sku: string;
            quantity: number;
            unitPriceCents: number;
            previousStock: number;
            newStock: number;
          }> = [];

          for (const [variantId, quantity] of qtyByVariant.entries()) {
            const row = db
              .prepare(
                `SELECT v.id as variantId, v.product_id as productId, v.name as variantName, v.sku,
                        COALESCE(v.price_cents, p.price_cents) as unitPriceCents,
                        v.stock, v.archived as variantArchived, p.archived as productArchived,
                        p.name as productName
                 FROM variants v
                 JOIN products p ON p.id = v.product_id
                 WHERE v.id = ?`,
              )
              .get(variantId) as
              | {
                  variantId: number;
                  productId: number;
                  variantName: string;
                  sku: string;
                  unitPriceCents: number;
                  stock: number;
                  variantArchived: number;
                  productArchived: number;
                  productName: string;
                }
              | undefined;

            if (!row) {
              throw new HttpError(404, 'One of the selected items no longer exists.');
            }
            if (row.variantArchived || row.productArchived) {
              throw new HttpError(400, `"${row.productName}" is archived and cannot be ordered.`);
            }

            const deductRes = db
              .prepare('UPDATE variants SET stock = stock - ? WHERE id = ? AND stock >= ?')
              .run(quantity, variantId, quantity);

            if (deductRes.changes !== 1) {
              throw new HttpError(
                409,
                `Insufficient stock for "${row.productName} (${row.variantName})". Only ${row.stock} left in stock.`,
              );
            }

            totalCents += row.unitPriceCents * quantity;
            preparedLines.push({
              productId: row.productId,
              variantId: row.variantId,
              productName: row.productName,
              variantName: row.variantName,
              sku: row.sku,
              quantity,
              unitPriceCents: row.unitPriceCents,
              previousStock: row.stock,
              newStock: row.stock - quantity,
            });
          }

          const history = [
            {
              status: 'placed',
              changedAt: now,
              changedBy: req.user!.name,
              note: 'Order created and stock reserved',
            },
          ];

          const orderRes = db
            .prepare(
              `INSERT INTO orders (order_number, customer_name, customer_email, customer_phone, shipping_address, notes, status, status_history, total_cents, created_by, placed_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'placed', ?, ?, ?, ?, ?)`,
            )
            .run(
              orderNumber,
              customerName,
              customerEmail,
              customerPhone,
              shippingAddress,
              notes,
              JSON.stringify(history),
              totalCents,
              req.user!.id,
              now,
              now,
            );
          const orderId = Number(orderRes.lastInsertRowid);

          const insItem = db.prepare(
            `INSERT INTO order_items (order_id, product_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          );
          const insMove = db.prepare(
            `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
             VALUES (?, ?, ?, ?, ?, 'order_placed', ?, ?, ?, ?, ?)`,
          );

          for (const line of preparedLines) {
            insItem.run(
              orderId,
              line.productId,
              line.variantId,
              line.productName,
              line.variantName,
              line.sku,
              line.quantity,
              line.unitPriceCents,
            );
            insMove.run(
              line.productId,
              line.variantId,
              -line.quantity,
              line.previousStock,
              line.newStock,
              `Order ${orderNumber}`,
              orderId,
              req.user!.id,
              req.user!.name,
              now,
            );
          }

          return { id: orderId, orderNumber, totalCents };
        })
        .immediate();

      res.status(201).json(created);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to place order.' });
    }
  });

  const handleOrderStatusUpdate = (
    req: AuthenticatedRequest,
    res: Response,
    forcedStatus?: string,
  ): void => {
    try {
      const orderId = parseIntId(req.params.id, 'order id');
      const nextStatus =
        forcedStatus ?? (typeof req.body?.status === 'string' ? req.body.status : '');

      if (!['placed', 'packed', 'shipped', 'delivered', 'cancelled'].includes(nextStatus)) {
        throw new HttpError(400, 'Invalid order status.');
      }

      const result = db
        .transaction(() => {
          const order = db
            .prepare(
              'SELECT id, order_number as orderNumber, status, status_history as statusHistory FROM orders WHERE id = ?',
            )
            .get(orderId) as
            | { id: number; orderNumber: string; status: string; statusHistory: string }
            | undefined;

          if (!order) {
            throw new HttpError(404, 'Order not found.');
          }

          if (order.status === 'cancelled' && nextStatus === 'cancelled') {
            throw new HttpError(400, 'This order is already cancelled.');
          }
          if (
            nextStatus === 'cancelled' &&
            (order.status === 'shipped' || order.status === 'delivered')
          ) {
            throw new HttpError(400, 'Shipped or delivered orders cannot be cancelled.');
          }

          const allowed = ALLOWED_ORDER_TRANSITIONS[order.status] || [];
          if (!allowed.includes(nextStatus)) {
            throw new HttpError(
              400,
              `Cannot change order status from "${order.status}" to "${nextStatus}".`,
            );
          }

          const now = new Date().toISOString();
          const history = safeJsonArray<{
            status: string;
            changedAt: string;
            changedBy: string;
            note: string;
          }>(order.statusHistory);

          history.push({
            status: nextStatus,
            changedAt: now,
            changedBy: req.user!.name,
            note:
              nextStatus === 'cancelled'
                ? 'Order cancelled and stock returned'
                : `Marked as ${nextStatus}`,
          });

          if (nextStatus === 'cancelled') {
            const cancelUpdate = db
              .prepare(
                `UPDATE orders
                 SET status = 'cancelled', status_history = ?, cancelled_at = ?, updated_at = ?
                 WHERE id = ? AND status IN ('placed', 'packed')`,
              )
              .run(JSON.stringify(history), now, now, orderId);

            if (cancelUpdate.changes !== 1) {
              throw new HttpError(
                409,
                'Order status changed concurrently and could not be cancelled.',
              );
            }

            const items = db
              .prepare(
                'SELECT product_id as productId, variant_id as variantId, quantity FROM order_items WHERE order_id = ?',
              )
              .all(orderId) as Array<{ productId: number; variantId: number; quantity: number }>;

            const getVar = db.prepare('SELECT stock FROM variants WHERE id = ?');
            const restoreVar = db.prepare('UPDATE variants SET stock = stock + ? WHERE id = ?');
            const insMove = db.prepare(
              `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
               VALUES (?, ?, ?, ?, ?, 'order_cancelled', ?, ?, ?, ?, ?)`,
            );

            for (const item of items) {
              const cur = getVar.get(item.variantId) as { stock: number } | undefined;
              const prevStock = cur?.stock ?? 0;
              const newStock = prevStock + item.quantity;
              restoreVar.run(item.quantity, item.variantId);
              insMove.run(
                item.productId,
                item.variantId,
                item.quantity,
                prevStock,
                newStock,
                `Returned from cancelled ${order.orderNumber}`,
                orderId,
                req.user!.id,
                req.user!.name,
                now,
              );
            }
          } else {
            const timestampCol =
              nextStatus === 'packed'
                ? 'packed_at'
                : nextStatus === 'shipped'
                  ? 'shipped_at'
                  : 'delivered_at';
            db.prepare(
              `UPDATE orders SET status = ?, status_history = ?, ${timestampCol} = ?, updated_at = ? WHERE id = ?`,
            ).run(nextStatus, JSON.stringify(history), now, now, orderId);
          }

          return { ok: true, status: nextStatus };
        })
        .immediate();

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to update order status.' });
    }
  };

  app.patch('/api/orders/:id/status', requireAuth, (req, res) =>
    handleOrderStatusUpdate(req, res),
  );
  app.post('/api/orders/:id/cancel', requireAuth, (req, res) =>
    handleOrderStatusUpdate(req, res, 'cancelled'),
  );

  // --- Dashboard & Reports ---
  const handleDashboard = (_req: AuthenticatedRequest, res: Response): void => {
    const todayPrefix = new Date().toISOString().slice(0, 10);

    const catalogRow = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM products WHERE archived = 0) as totalProducts,
           (SELECT COALESCE(SUM(v.stock), 0) FROM variants v JOIN products p ON p.id = v.product_id WHERE p.archived = 0 AND v.archived = 0) as totalStockUnits`,
      )
      .get() as { totalProducts: number; totalStockUnits: number };

    const todaySummary = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END), 0) as dailySalesCents,
           COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as todayOrderCount
         FROM orders
         WHERE substr(placed_at, 1, 10) = ?`,
      )
      .get(todayPrefix) as { dailySalesCents: number; todayOrderCount: number };

    const orderCounts = db
      .prepare(
        `SELECT
           COUNT(*) as totalOrders,
           COUNT(CASE WHEN status IN ('placed', 'packed') THEN 1 END) as pendingCount
         FROM orders`,
      )
      .get() as { totalOrders: number; pendingCount: number };

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const revenue30dRow = db
      .prepare(
        `SELECT COALESCE(SUM(total_cents), 0) as revenue30dCents, COUNT(*) as orders30dCount
         FROM orders
         WHERE status != 'cancelled' AND placed_at >= ?`,
      )
      .get(thirtyDaysAgo) as { revenue30dCents: number; orders30dCount: number };

    // 14-day daily sales series
    const dailyRows = db
      .prepare(
        `SELECT substr(placed_at, 1, 10) as day,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END), 0) as salesCents,
                COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as orderCount
         FROM orders
         WHERE placed_at >= ?
         GROUP BY day
         ORDER BY day ASC`,
      )
      .all(new Date(Date.now() - 13 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)) as Array<{
      day: string;
      salesCents: number;
      orderCount: number;
    }>;

    const dailyMap = new Map(dailyRows.map((r) => [r.day, r]));
    const salesSeries: Array<{ day: string; label: string; salesCents: number; orderCount: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const isoDay = d.toISOString().slice(0, 10);
      const hit = dailyMap.get(isoDay);
      salesSeries.push({
        day: isoDay,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        salesCents: hit?.salesCents ?? 0,
        orderCount: hit?.orderCount ?? 0,
      });
    }

    // 8-week weekly series
    const weeklyRows = db
      .prepare(
        `SELECT strftime('%Y-W%W', placed_at) as weekKey,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END), 0) as salesCents,
                COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as orderCount
         FROM orders
         WHERE placed_at >= datetime('now', '-56 days')
         GROUP BY weekKey
         ORDER BY weekKey ASC`,
      )
      .all() as Array<{ weekKey: string; salesCents: number; orderCount: number }>;

    const weeklySeries = weeklyRows.map((w) => ({
      day: w.weekKey,
      label: w.weekKey,
      salesCents: w.salesCents,
      orderCount: w.orderCount,
    }));

    // 6-month monthly series
    const monthlyRows = db
      .prepare(
        `SELECT substr(placed_at, 1, 7) as monthKey,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END), 0) as salesCents,
                COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as orderCount
         FROM orders
         WHERE placed_at >= datetime('now', '-180 days')
         GROUP BY monthKey
         ORDER BY monthKey ASC`,
      )
      .all() as Array<{ monthKey: string; salesCents: number; orderCount: number }>;

    const monthlySeries = monthlyRows.map((m) => ({
      day: m.monthKey,
      label: m.monthKey,
      salesCents: m.salesCents,
      orderCount: m.orderCount,
    }));

    const topProducts = db
      .prepare(
        `SELECT oi.product_id as productId, p.name, p.sku, p.category, p.image_url as imageUrl,
                SUM(oi.quantity) as unitsSold,
                SUM(oi.quantity * oi.unit_price_cents) as revenueCents
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         WHERE o.status != 'cancelled' AND o.placed_at >= ?
         GROUP BY oi.product_id
         ORDER BY revenueCents DESC
         LIMIT 5`,
      )
      .all(thirtyDaysAgo);

    const lowStockProducts = db
      .prepare(
        `SELECT p.id, p.name, p.sku, p.category, p.low_stock_limit as lowStockLimit,
                COALESCE(SUM(v.stock), 0) as totalStock
         FROM products p
         LEFT JOIN variants v ON v.product_id = p.id AND v.archived = 0
         WHERE p.archived = 0
         GROUP BY p.id
         HAVING totalStock <= p.low_stock_limit
         ORDER BY totalStock ASC, p.name ASC`,
      )
      .all() as Array<{
      id: number;
      name: string;
      sku: string;
      category: string;
      lowStockLimit: number;
      totalStock: number;
    }>;

    const inventoryOverview = db
      .prepare(
        `SELECT p.category,
                COUNT(DISTINCT p.id) as productCount,
                COALESCE(SUM(v.stock), 0) as totalUnits
         FROM products p
         LEFT JOIN variants v ON v.product_id = p.id AND v.archived = 0
         WHERE p.archived = 0
         GROUP BY p.category
         ORDER BY totalUnits DESC`,
      )
      .all() as Array<{ category: string; productCount: number; totalUnits: number }>;

    const recentOrders = db
      .prepare(
        `SELECT id, order_number as orderNumber, customer_name as customerName,
                status, total_cents as totalCents, placed_at as placedAt
         FROM orders
         ORDER BY placed_at DESC, id DESC
         LIMIT 5`,
      )
      .all();

    const recentMovements = db
      .prepare(
        `SELECT m.id, p.name as productName, v.sku, m.delta, m.reason, m.user_name as userName, m.created_at as createdAt
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         JOIN variants v ON v.id = m.variant_id
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 5`,
      )
      .all();

    res.json({
      kpis: {
        totalProducts: catalogRow.totalProducts,
        totalStockUnits: catalogRow.totalStockUnits,
        dailySalesCents: todaySummary.dailySalesCents,
        todayOrderCount: todaySummary.todayOrderCount,
        totalOrders: orderCounts.totalOrders,
        pendingFulfillmentCount: orderCounts.pendingCount,
        lowStockCount: lowStockProducts.length,
        revenue30dCents: revenue30dRow.revenue30dCents,
        orders30dCount: revenue30dRow.orders30dCount,
      },
      salesSeries,
      weeklySeries,
      monthlySeries,
      topProducts,
      lowStockProducts: lowStockProducts.slice(0, 8),
      inventoryOverview,
      recentOrders,
      recentMovements,
    });
  };

  app.get('/api/reports/dashboard', requireAuth, handleDashboard);
  app.get('/api/dashboard/summary', requireAuth, handleDashboard);

  // --- Restock Advisor (configurable target coverage days, default 15) ---
  const handleRestockAdvisor = (req: AuthenticatedRequest, res: Response): void => {
    const rawCoverage = Number(req.query.coverageDays ?? 15);
    const coverageDays =
      Number.isFinite(rawCoverage) && rawCoverage >= 1 && rawCoverage <= 120
        ? Math.round(rawCoverage)
        : 15;

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const rows = db
      .prepare(
        `SELECT p.id as productId, p.name, p.sku, p.category, p.low_stock_limit as lowStockLimit,
                p.price_cents as priceCents, p.image_url as imageUrl,
                COALESCE((SELECT SUM(v.stock) FROM variants v WHERE v.product_id = p.id AND v.archived = 0), 0) as currentStock,
                COALESCE((
                  SELECT SUM(oi.quantity)
                  FROM order_items oi
                  JOIN orders o ON o.id = oi.order_id
                  WHERE oi.product_id = p.id AND o.status != 'cancelled' AND o.placed_at >= ?
                ), 0) as sold30d
         FROM products p
         WHERE p.archived = 0`,
      )
      .all(thirtyDaysAgo) as Array<{
      productId: number;
      name: string;
      sku: string;
      category: string;
      lowStockLimit: number;
      priceCents: number;
      imageUrl: string;
      currentStock: number;
      sold30d: number;
    }>;

    const variants = db
      .prepare(
        'SELECT id, product_id as productId, name, sku, stock FROM variants WHERE archived = 0 ORDER BY stock ASC',
      )
      .all() as Array<{
      id: number;
      productId: number;
      name: string;
      sku: string;
      stock: number;
    }>;

    const variantsByProduct = new Map<number, typeof variants>();
    for (const v of variants) {
      const list = variantsByProduct.get(v.productId) || [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }

    const recommendations = rows.map((row) => {
      const prodVariants = variantsByProduct.get(row.productId) || [];
      const lowestVariant = prodVariants[0] || null;

      if (row.sold30d === 0) {
        return {
          ...row,
          avgDailySales: 0,
          daysLeft: null as number | null,
          targetStock: 0,
          recommendedReorderQty: 0,
          status: 'insufficient_data' as const,
          statusLabel: 'Not enough sales data',
          explanation: 'No non-cancelled orders in the past 30 days to establish demand velocity.',
          lowestVariant,
        };
      }

      const avgDailySales = row.sold30d / 30;
      const daysLeft = Number((row.currentStock / avgDailySales).toFixed(1));
      const targetStock = Math.ceil(avgDailySales * coverageDays);
      const recommendedReorderQty = Math.max(0, targetStock - row.currentStock);

      let status: 'out_of_stock' | 'critical' | 'warning' | 'healthy';
      let statusLabel: string;
      if (row.currentStock === 0) {
        status = 'out_of_stock';
        statusLabel = 'Critical';
      } else if (daysLeft <= 5 || row.currentStock <= row.lowStockLimit) {
        status = 'critical';
        statusLabel = 'Critical';
      } else if (daysLeft <= coverageDays || recommendedReorderQty > 0) {
        status = 'warning';
        statusLabel = 'Low Stock';
      } else {
        status = 'healthy';
        statusLabel = 'Healthy';
      }

      const explanation =
        recommendedReorderQty > 0
          ? `Sold ${row.sold30d} units in 30d (${avgDailySales.toFixed(2)}/day). ${row.currentStock} left (~${daysLeft}d) vs ${coverageDays}-day target of ${targetStock} units.`
          : `Sold ${row.sold30d} units in 30d (${avgDailySales.toFixed(2)}/day). ${row.currentStock} units covers ~${daysLeft} days (>= ${coverageDays}d target).`;

      return {
        ...row,
        avgDailySales: Number(avgDailySales.toFixed(2)),
        daysLeft,
        targetStock,
        recommendedReorderQty,
        status,
        statusLabel,
        explanation,
        lowestVariant,
      };
    });

    const rank: Record<string, number> = {
      out_of_stock: 0,
      critical: 1,
      warning: 2,
      healthy: 3,
      insufficient_data: 4,
    };

    recommendations.sort((a, b) => {
      const diff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (diff !== 0) return diff;
      if (a.daysLeft !== null && b.daysLeft !== null) return a.daysLeft - b.daysLeft;
      return a.name.localeCompare(b.name);
    });

    res.json({ coverageDays, recommendations });
  };

  app.get('/api/reports/restock-advisor', requireAuth, handleRestockAdvisor);
  app.get('/api/inventory/restock-advisor', requireAuth, handleRestockAdvisor);

  // --- CSV Exports ---
  const handleExportOrdersCsv = (_req: AuthenticatedRequest, res: Response): void => {
    const rows = db
      .prepare(
        `SELECT o.order_number as orderNumber, o.customer_name as customerName,
                o.customer_email as customerEmail, o.customer_phone as customerPhone,
                o.status, ROUND(o.total_cents / 100.0, 2) as totalDollars,
                o.placed_at as placedAt, o.packed_at as packedAt,
                o.shipped_at as shippedAt, o.delivered_at as deliveredAt,
                o.cancelled_at as cancelledAt
         FROM orders o
         ORDER BY o.placed_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    const headers = [
      'Order Number',
      'Customer Name',
      'Customer Email',
      'Customer Phone',
      'Status',
      'Total (INR)',
      'Placed At',
      'Packed At',
      'Shipped At',
      'Delivered At',
      'Cancelled At',
    ];
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.orderNumber,
          r.customerName,
          r.customerEmail,
          r.customerPhone,
          r.status,
          r.totalDollars,
          r.placedAt,
          r.packedAt,
          r.shippedAt,
          r.deliveredAt,
          r.cancelledAt,
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="stockpilot-orders.csv"');
    res.send(lines.join('\n'));
  };

  const handleExportStockCsv = (_req: AuthenticatedRequest, res: Response): void => {
    const rows = db
      .prepare(
        `SELECT p.sku as productSku, p.name as productName, p.category,
                v.sku as variantSku, v.name as variantName, v.stock,
                p.low_stock_limit as lowStockLimit,
                ROUND(COALESCE(v.price_cents, p.price_cents) / 100.0, 2) as unitPriceDollars
         FROM variants v
         JOIN products p ON p.id = v.product_id
         WHERE p.archived = 0 AND v.archived = 0
         ORDER BY p.name ASC, v.name ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    const headers = [
      'Product SKU',
      'Product Name',
      'Category',
      'Variant SKU',
      'Variant Name',
      'Current Stock',
      'Product Low-Stock Limit',
      'Unit Price (INR)',
    ];
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.productSku,
          r.productName,
          r.category,
          r.variantSku,
          r.variantName,
          r.stock,
          r.lowStockLimit,
          r.unitPriceDollars,
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="stockpilot-stock.csv"');
    res.send(lines.join('\n'));
  };

  const handleExportLowStockCsv = (_req: AuthenticatedRequest, res: Response): void => {
    const rows = db
      .prepare(
        `SELECT p.sku, p.name, p.category, p.low_stock_limit as lowStockLimit,
                COALESCE(SUM(v.stock), 0) as currentStock
         FROM products p
         LEFT JOIN variants v ON v.product_id = p.id AND v.archived = 0
         WHERE p.archived = 0
         GROUP BY p.id
         HAVING currentStock <= p.low_stock_limit
         ORDER BY currentStock ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    const headers = ['SKU', 'Product Name', 'Category', 'Current Stock', 'Low-Stock Limit'];
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [r.sku, r.name, r.category, r.currentStock, r.lowStockLimit].map(escapeCsvCell).join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="stockpilot-low-stock.csv"');
    res.send(lines.join('\n'));
  };

  app.get('/api/reports/export/orders', requireAuth, handleExportOrdersCsv);
  app.get('/api/reports/orders/export', requireAuth, handleExportOrdersCsv);
  app.get('/api/reports/export/stock', requireAuth, handleExportStockCsv);
  app.get('/api/reports/stock/export', requireAuth, handleExportStockCsv);
  app.get('/api/reports/low-stock/export', requireAuth, handleExportLowStockCsv);

  // --- AI Routes (Server-side Gemini only, rate-limited) ---
  const handleAiDescription = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
      const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim() : '';
      const features =
        typeof req.body?.features === 'string'
          ? req.body.features.trim()
          : typeof req.body?.specs === 'string'
            ? req.body.specs.trim()
            : '';
      const targetAudience =
        typeof req.body?.targetAudience === 'string' ? req.body.targetAudience.trim() : '';
      const keywords = typeof req.body?.keywords === 'string' ? req.body.keywords.trim() : '';
      const tone = typeof req.body?.tone === 'string' ? req.body.tone.trim() : '';
      const priceDollars =
        typeof req.body?.priceDollars === 'number' && Number.isFinite(req.body.priceDollars)
          ? req.body.priceDollars
          : undefined;

      if (name.length < 2 || name.length > 140) {
        res.status(400).json({ error: 'Product name must be between 2 and 140 characters.' });
        return;
      }

      const result = await generateProductCopy({
        name,
        category: category || 'General Merchandise',
        sku,
        priceDollars,
        features,
        targetAudience,
        keywords,
        tone,
      });

      res.json(result);
    } catch (err) {
      const statusCode =
        typeof (err as Error & { statusCode?: number }).statusCode === 'number'
          ? (err as Error & { statusCode: number }).statusCode
          : 502;
      const message =
        err instanceof Error
          ? err.message
          : 'AI generator could not complete the request. You can type the description manually.';
      res.status(statusCode).json({ error: message });
    }
  };

  app.post('/api/ai/product-description', requireAuth, aiLimiter, handleAiDescription);
  app.post('/api/ai/generate-description', requireAuth, aiLimiter, handleAiDescription);

  app.post(
    '/api/ai/restock-insights',
    requireAuth,
    aiLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const items = Array.isArray(req.body?.items) ? req.body.items : [];
        if (items.length === 0) {
          res.status(400).json({ error: 'No active restock data available to summarize.' });
          return;
        }
        const result = await generateRestockInsights(items);
        res.json(result);
      } catch (err) {
        const statusCode =
          typeof (err as Error & { statusCode?: number }).statusCode === 'number'
            ? (err as Error & { statusCode: number }).statusCode
            : 502;
        const message =
          err instanceof Error
            ? err.message
            : 'AI restock briefing is temporarily unavailable.';
        res.status(statusCode).json({ error: message });
      }
    },
  );
}
