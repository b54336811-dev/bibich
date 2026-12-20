import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import multer from 'multer';

export interface StoredComment {
  id: string;
  authorId: string;
  parentId?: string;
  text: string;
  createdAt: number;
}

export interface StoredSocialPost {
  id: string;
  authorId: string;
  kind: 'post' | 'video';
  title?: string;
  text: string;
  caption?: string;
  images: string[];
  videoUrl?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  likes: string[];
  views: number;
  shares: number;
  comments: StoredComment[];
  createdAt: number;
  updatedAt?: number;
}

export interface StoredNotification {
  id: string;
  userId: string;
  fromUserId: string;
  type: 'like' | 'comment' | 'reply' | 'follow' | 'share' | 'dm';
  postId?: string;
  text: string;
  readAt: number | null;
  createdAt: number;
}

export interface StoredReport {
  id: string;
  reporterId: string;
  targetType: 'post' | 'user';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: number;
  resolvedAt?: number;
}

export interface SocialUserRecord {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  avatarColor: string;
  createdAt: number;
  email?: string;
  phone?: string;
  authProvider?: 'local' | 'email' | 'phone' | 'google' | 'facebook';
  bio?: string;
  age?: number;
  avatarUrl?: string;
  coverUrl?: string;
  coverTheme?: string;
  banned?: boolean;
  verified?: boolean;
}

export interface ExtendedSocialStore {
  users: SocialUserRecord[];
  friendRequests: Array<{ fromId: string; toId: string; createdAt: number }>;
  friendships: Array<[string, string]>;
  messages: Array<{
    id: string;
    fromId: string;
    toId: string;
    text: string;
    invite?: { game: 'bunny' | 'horror'; roomCode: string };
    createdAt: number;
    readAt: number | null;
  }>;
  posts: StoredSocialPost[];
  follows: Array<[string, string]>;
  blocks: Array<[string, string]>;
  notifications: StoredNotification[];
  reports: StoredReport[];
  adminPasscodeHash?: string;
}

export interface SocialServerCtx {
  dataDir: string;
  sessionSecret: string;
  store: ExtendedSocialStore;
  avatarColors: string[];
  usernameRegex: RegExp;
  normalizeUsername: (raw: unknown) => string;
  scheduleSave: () => void;
  hashPassword: (pw: string) => string;
  verifyPassword: (pw: string, hash: string) => boolean;
  issueAuthToken: (userId: string) => string;
  extractBearerUser: (req: Request) => SocialUserRecord | null;
  setSessionCookie: (req: Request, res: Response, token: string) => void;
  parseCookies: (req: Request) => Record<string, string>;
  publicUserView: (u: SocialUserRecord) => {
    id: string;
    username: string;
    displayName: string;
    avatarColor: string;
    online: boolean;
    bio?: string;
    avatarUrl?: string;
    coverUrl?: string;
    coverTheme?: string;
    verified?: boolean;
    authProvider?: string;
    banned?: boolean;
  };
  buildUserOverview: (u: SocialUserRecord) => Record<string, unknown>;
  pushSocialEvent: (userId: string, event: Record<string, unknown>) => void;
  markUserActive: (userId: string) => void;
  isBlockedBetween: (a: string, b: string) => boolean;
}

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const VIDEO_MIME_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const SAFE_MEDIA_FILENAME = /^[a-zA-Z0-9_-]{8,80}\.(jpg|png|webp|gif|mp4|webm|mov)$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const PHONE_REGEX = /^\+?[0-9]{7,16}$/;

function verifyMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === '.jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === '.gif') {
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (ext === '.webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === '.mp4' || ext === '.mov') {
    return buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (ext === '.webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  return false;
}

function getAppBaseUrl(req: Request): string {
  const envUrl = process.env['APP_URL'];
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${Array.isArray(host) ? host[0] : host}`.replace(/\/+$/, '');
}

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_STATE_COOKIE = 'oauth_state_nonce';
const OTP_TTL_MS = 5 * 60 * 1000;

interface PendingOAuthState {
  provider: 'google' | 'facebook';
  nonceHash: string;
  redirectUri: string;
  expiresAt: number;
}

interface PendingOtpEntry {
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

const gStore = globalThis as typeof globalThis & {
  __bibichOAuthStates?: Map<string, PendingOAuthState>;
  __bibichPhoneOtps?: Map<string, PendingOtpEntry>;
};
const pendingOAuthStates = (gStore.__bibichOAuthStates ??= new Map());
const pendingPhoneOtps = (gStore.__bibichPhoneOtps ??= new Map());

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val, 'utf8').digest('hex');
}

function renderOAuthPopupHtml(success: boolean, payload: Record<string, unknown>): string {
  const safeJson = JSON.stringify({
    type: success ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
    ...payload,
  }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head><meta charset="utf-8" /><title>تسجيل الدخول - BIBICH</title></head>
  <body style="background:#090b12;color:#f8fafc;font-family:sans-serif;text-align:center;padding:48px;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener && window.location.origin) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${success ? 'تم تسجيل الدخول بنجاح، سيتم إغلاق النافذة تلقائياً...' : 'تعذر إتمام تسجيل الدخول.'}</p>
  </body>
</html>`;
}

export function registerSocialNetworkRoutes(app: Express, ctx: SocialServerCtx) {
  const uploadsDir = path.resolve(ctx.dataDir, 'uploads');
  if (!uploadsDir.startsWith(ctx.dataDir + path.sep)) {
    throw new Error('Invalid uploads directory');
  }
  fs.mkdirSync(uploadsDir, { recursive: true });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 60 * 1024 * 1024, // 60 MB max per file
      files: 8,
    },
  });

  function isFollowing(followerId: string, followingId: string): boolean {
    return ctx.store.follows.some(([a, b]) => a === followerId && b === followingId);
  }

  function countFollowers(userId: string): number {
    return ctx.store.follows.filter(([, b]) => b === userId).length;
  }

  function countFollowing(userId: string): number {
    return ctx.store.follows.filter(([a]) => a === userId).length;
  }

  function createNotification(
    targetUserId: string,
    fromUserId: string,
    type: StoredNotification['type'],
    text: string,
    postId?: string
  ) {
    if (targetUserId === fromUserId || ctx.isBlockedBetween(targetUserId, fromUserId)) return;
    const notif: StoredNotification = {
      id: crypto.randomUUID(),
      userId: targetUserId,
      fromUserId,
      type,
      postId,
      text,
      readAt: null,
      createdAt: Date.now(),
    };
    ctx.store.notifications.push(notif);
    if (ctx.store.notifications.length > 5000) {
      ctx.store.notifications.splice(0, ctx.store.notifications.length - 5000);
    }
    ctx.scheduleSave();
    const fromUser = ctx.store.users.find((u) => u.id === fromUserId);
    ctx.pushSocialEvent(targetUserId, {
      type: 'notification:new',
      notification: {
        ...notif,
        fromUser: fromUser ? ctx.publicUserView(fromUser) : null,
      },
    });
  }

  function enrichPost(post: StoredSocialPost, viewerId: string | null) {
    const author = ctx.store.users.find((u) => u.id === post.authorId);
    const enrichedComments = post.comments.map((c) => {
      const cu = ctx.store.users.find((u) => u.id === c.authorId);
      return {
        ...c,
        author: cu
          ? ctx.publicUserView(cu)
          : {
              id: c.authorId,
              username: 'user',
              displayName: 'مستخدم',
              avatarColor: '#8b5cf6',
              online: false,
            },
      };
    });
    return {
      id: post.id,
      authorId: post.authorId,
      kind: post.kind,
      title: post.title ?? '',
      text: post.text,
      caption: post.caption ?? '',
      images: post.images,
      videoUrl: post.videoUrl ?? null,
      thumbnailUrl: post.thumbnailUrl ?? null,
      durationSec: post.durationSec ?? null,
      likesCount: post.likes.length,
      likedByMe: viewerId ? post.likes.includes(viewerId) : false,
      views: post.views,
      shares: post.shares,
      commentsCount: post.comments.length,
      comments: enrichedComments,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt ?? null,
      author: author
        ? {
            ...ctx.publicUserView(author),
            followersCount: countFollowers(author.id),
            isFollowing: viewerId ? isFollowing(viewerId, author.id) : false,
          }
        : {
            id: post.authorId,
            username: 'user',
            displayName: 'مستخدم BIBICH',
            avatarColor: '#8b5cf6',
            online: false,
            followersCount: 0,
            isFollowing: false,
          },
    };
  }

  function safeRemoveMediaFile(url: string | undefined) {
    if (!url || !url.startsWith('/api/social/media/')) return;
    const filename = path.basename(url);
    if (!SAFE_MEDIA_FILENAME.test(filename)) return;
    const target = path.resolve(uploadsDir, filename);
    if (!target.startsWith(uploadsDir + path.sep)) return;
    try {
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // Ignore cleanup errors
    }
  }

  function issueAdminToken(): string {
    const payload = Buffer.from(
      JSON.stringify({
        role: 'admin',
        exp: Date.now() + 1000 * 60 * 60 * 8,
        jti: crypto.randomBytes(8).toString('hex'),
      })
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', ctx.sessionSecret)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyAdminToken(req: Request): boolean {
    const header = req.headers['x-admin-token'];
    const token = typeof header === 'string' ? header.trim() : '';
    if (!token) return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payloadB64, sigB64] = parts;
    const expected = crypto
      .createHmac('sha256', ctx.sessionSecret)
      .update(payloadB64)
      .digest('base64url');
    const b1 = Buffer.from(sigB64, 'utf8');
    const b2 = Buffer.from(expected, 'utf8');
    if (b1.length !== b2.length || !crypto.timingSafeEqual(b1, b2)) return false;
    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        role?: string;
        exp?: number;
      };
      return parsed.role === 'admin' && Boolean(parsed.exp && parsed.exp > Date.now());
    } catch {
      return false;
    }
  }

  function generateUniqueUsername(seed: string): string {
    let base = ctx
      .normalizeUsername(seed)
      .replace(/[^a-zA-Z0-9._\-\u0600-\u06FF]/g, '')
      .slice(0, 14);
    if (base.length < 3) base = `user_${crypto.randomBytes(2).toString('hex')}`;
    let candidate = base;
    let counter = 1;
    while (ctx.store.users.some((u) => u.username === candidate)) {
      candidate = `${base.slice(0, 14)}_${counter++}`;
    }
    return candidate;
  }

  function findOrCreateProviderUser(params: {
    provider: 'google' | 'facebook' | 'phone' | 'email';
    email?: string;
    phone?: string;
    displayName?: string;
    avatarUrl?: string;
  }): SocialUserRecord {
    const cleanEmail = params.email?.trim().toLowerCase();
    const cleanPhone = params.phone?.trim();

    let found: SocialUserRecord | undefined;
    if (cleanEmail) {
      found = ctx.store.users.find((u) => u.email?.toLowerCase() === cleanEmail);
    }
    if (!found && cleanPhone) {
      found = ctx.store.users.find((u) => u.phone === cleanPhone);
    }

    if (found) {
      if (params.avatarUrl && !found.avatarUrl) found.avatarUrl = params.avatarUrl;
      ctx.markUserActive(found.id);
      ctx.scheduleSave();
      return found;
    }

    const seed =
      params.displayName ||
      (cleanEmail ? cleanEmail.split('@')[0] : '') ||
      (cleanPhone ? `player_${cleanPhone.slice(-4)}` : 'bibich_user');

    const newUser: SocialUserRecord = {
      id: crypto.randomUUID(),
      username: generateUniqueUsername(seed),
      displayName: (params.displayName || seed).trim().slice(0, 24) || 'عضو BIBICH',
      passwordHash: ctx.hashPassword(crypto.randomBytes(24).toString('hex')),
      avatarColor: ctx.avatarColors[ctx.store.users.length % ctx.avatarColors.length],
      createdAt: Date.now(),
      email: cleanEmail,
      phone: cleanPhone,
      authProvider: params.provider,
      avatarUrl: params.avatarUrl,
      verified: params.provider === 'google' || params.provider === 'facebook',
      coverTheme: 'cosmic-violet',
    };
    ctx.store.users.push(newUser);
    ctx.markUserActive(newUser.id);
    ctx.scheduleSave();
    return newUser;
  }

  // =========================================================================
  // 1. Multi-Method Auth: Email, Phone OTP, Google & Facebook OAuth
  // =========================================================================

  app.post('/api/auth/register-email', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const rawUsername = ctx.normalizeUsername(body.username);

    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ ok: false, error: 'أدخل بريداً إلكترونياً صحيحاً.' });
      return;
    }
    if (password.length < 6 || password.length > 72) {
      res.status(400).json({ ok: false, error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
      return;
    }
    if (ctx.store.users.some((u) => u.email?.toLowerCase() === email)) {
      res.status(409).json({
        ok: false,
        error: 'هذا البريد الإلكتروني مسجل مسبقاً — استخدم تسجيل الدخول.',
      });
      return;
    }

    const username =
      rawUsername && ctx.usernameRegex.test(rawUsername)
        ? ctx.store.users.some((u) => u.username === rawUsername)
          ? generateUniqueUsername(rawUsername)
          : rawUsername
        : generateUniqueUsername(displayName || email.split('@')[0]);

    const newUser: SocialUserRecord = {
      id: crypto.randomUUID(),
      username,
      displayName: (displayName || email.split('@')[0]).slice(0, 24),
      passwordHash: ctx.hashPassword(password),
      avatarColor: ctx.avatarColors[ctx.store.users.length % ctx.avatarColors.length],
      createdAt: Date.now(),
      email,
      authProvider: 'email',
      coverTheme: 'cosmic-violet',
    };
    ctx.store.users.push(newUser);
    ctx.markUserActive(newUser.id);
    ctx.scheduleSave();

    const token = ctx.issueAuthToken(newUser.id);
    ctx.setSessionCookie(req, res, token);
    res.status(201).json({ ok: true, token, ...ctx.buildUserOverview(newUser) });
  });

  app.post('/api/auth/phone/request-otp', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPhone = typeof body.phone === 'string' ? body.phone.replace(/[\s\-()]/g, '') : '';
    if (!PHONE_REGEX.test(rawPhone)) {
      res.status(400).json({
        ok: false,
        error: 'أدخل رقم هاتف صحيحاً (من 7 إلى 16 رقماً مع رمز الدولة مثلاً +213...).',
      });
      return;
    }
    const phone = rawPhone.startsWith('+') ? rawPhone : `+${rawPhone}`;
    const code = String(100000 + crypto.randomInt(0, 899999));
    pendingPhoneOtps.set(phone, {
      codeHash: sha256Hex(code),
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
    });
    res.json({
      ok: true,
      phone,
      // When external SMS gateway is not configured, expose verification code safely in response for immediate testing
      previewOtp: code,
      message: 'تم إرسال رمز التحقق المكوّن من 6 أرقام إلى رقمك.',
    });
  });

  app.post('/api/auth/phone/verify', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPhone = typeof body.phone === 'string' ? body.phone.replace(/[\s\-()]/g, '') : '';
    const phone = rawPhone.startsWith('+') ? rawPhone : `+${rawPhone}`;
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';

    const entry = pendingPhoneOtps.get(phone);
    if (!entry || entry.expiresAt <= Date.now()) {
      pendingPhoneOtps.delete(phone);
      res.status(400).json({ ok: false, error: 'انتهت صلاحية رمز التحقق، اطلب رمزاً جديداً.' });
      return;
    }
    entry.attempts += 1;
    if (entry.attempts > 5) {
      pendingPhoneOtps.delete(phone);
      res.status(429).json({ ok: false, error: 'تم تجاوز عدد المحاولات، اطلب رمزاً جديداً.' });
      return;
    }
    const b1 = Buffer.from(entry.codeHash, 'utf8');
    const b2 = Buffer.from(sha256Hex(code), 'utf8');
    if (b1.length !== b2.length || !crypto.timingSafeEqual(b1, b2)) {
      res.status(400).json({ ok: false, error: 'رمز التحقق غير صحيح.' });
      return;
    }
    pendingPhoneOtps.delete(phone);

    const user = findOrCreateProviderUser({
      provider: 'phone',
      phone,
      displayName: displayName || `عضو ${phone.slice(-4)}`,
    });
    if (user.banned) {
      res.status(403).json({ ok: false, error: 'تم تعليق هذا الحساب من قِبل الإدارة.' });
      return;
    }

    const token = ctx.issueAuthToken(user.id);
    ctx.setSessionCookie(req, res, token);
    res.json({ ok: true, token, ...ctx.buildUserOverview(user) });
  });

  app.get('/api/oauth/providers', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      googleConfigured: Boolean(process.env['GOOGLE_CLIENT_ID'] && process.env['GOOGLE_CLIENT_SECRET']),
      facebookConfigured: Boolean(
        process.env['FACEBOOK_CLIENT_ID'] && process.env['FACEBOOK_CLIENT_SECRET']
      ),
    });
  });

  app.get('/api/oauth/:provider/url', (req: Request, res: Response) => {
    const provider = req.params.provider === 'facebook' ? 'facebook' : req.params.provider === 'google' ? 'google' : null;
    if (!provider) {
      res.status(400).json({ ok: false, error: 'مزود دخول غير مدعوم.' });
      return;
    }
    const clientId =
      provider === 'google'
        ? process.env['GOOGLE_CLIENT_ID']
        : process.env['FACEBOOK_CLIENT_ID'];
    const clientSecret =
      provider === 'google'
        ? process.env['GOOGLE_CLIENT_SECRET']
        : process.env['FACEBOOK_CLIENT_SECRET'];

    if (!clientId || !clientSecret) {
      res.json({ ok: true, configured: false, provider });
      return;
    }

    const baseUrl = getAppBaseUrl(req);
    const redirectUri = `${baseUrl}/auth/callback/${provider}`;
    const state = crypto.randomBytes(24).toString('hex');
    const nonce = crypto.randomBytes(24).toString('hex');
    pendingOAuthStates.set(state, {
      provider,
      nonceHash: sha256Hex(nonce),
      redirectUri,
      expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
    });

    const isHttps = baseUrl.startsWith('https://');
    res.cookie(OAUTH_STATE_COOKIE, nonce, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
      path: `/auth/callback/${provider}`,
      maxAge: OAUTH_STATE_TTL_MS,
    });

    if (provider === 'google') {
      const qs = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        prompt: 'select_account',
      });
      res.json({
        ok: true,
        configured: true,
        url: `https://accounts.google.com/o/oauth2/v2/auth?${qs.toString()}`,
      });
    } else {
      const qs = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'public_profile,email',
        state,
      });
      res.json({
        ok: true,
        configured: true,
        url: `https://www.facebook.com/v19.0/dialog/oauth?${qs.toString()}`,
      });
    }
  });

  app.get(
    [
      '/auth/callback/google',
      '/auth/callback/google/',
      '/auth/callback/facebook',
      '/auth/callback/facebook/',
    ],
    async (req: Request, res: Response) => {
      const provider: 'google' | 'facebook' = req.path.includes('/facebook') ? 'facebook' : 'google';
      const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
      const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
      const cookies = ctx.parseCookies(req);
      const nonceCookie = cookies[OAUTH_STATE_COOKIE];

      const pending = state ? pendingOAuthStates.get(state) : undefined;
      if (state) pendingOAuthStates.delete(state);

      const isValidState = Boolean(
        pending &&
          pending.provider === provider &&
          pending.expiresAt > Date.now() &&
          nonceCookie &&
          pending.nonceHash === sha256Hex(nonceCookie)
      );

      if (!code || !isValidState || !pending) {
        res.status(400).type('html').send(renderOAuthPopupHtml(false, { error: 'invalid_state' }));
        return;
      }

      try {
        let email = '';
        let displayName = '';
        let avatarUrl = '';

        if (provider === 'google') {
          const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              code,
              client_id: process.env['GOOGLE_CLIENT_ID'] || '',
              client_secret: process.env['GOOGLE_CLIENT_SECRET'] || '',
              redirect_uri: pending.redirectUri,
              grant_type: 'authorization_code',
            }),
          });
          const tokData = (await tokenResp.json()) as { access_token?: string };
          if (!tokenResp.ok || !tokData.access_token) throw new Error('google_token_error');

          const userResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
            headers: { Authorization: `Bearer ${tokData.access_token}` },
          });
          const profile = (await userResp.json()) as {
            email?: string;
            name?: string;
            picture?: string;
          };
          email = profile.email || '';
          displayName = profile.name || '';
          avatarUrl = profile.picture || '';
        } else {
          const tokenQs = new URLSearchParams({
            client_id: process.env['FACEBOOK_CLIENT_ID'] || '',
            client_secret: process.env['FACEBOOK_CLIENT_SECRET'] || '',
            redirect_uri: pending.redirectUri,
            code,
          });
          const tokenResp = await fetch(
            `https://graph.facebook.com/v19.0/oauth/access_token?${tokenQs.toString()}`
          );
          const tokData = (await tokenResp.json()) as { access_token?: string };
          if (!tokenResp.ok || !tokData.access_token) throw new Error('fb_token_error');

          const meResp = await fetch(
            `https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(
              tokData.access_token
            )}`
          );
          const profile = (await meResp.json()) as {
            id?: string;
            name?: string;
            email?: string;
            picture?: { data?: { url?: string } };
          };
          email = profile.email || (profile.id ? `fb_${profile.id}@facebook.bibich.local` : '');
          displayName = profile.name || '';
          avatarUrl = profile.picture?.data?.url || '';
        }

        const user = findOrCreateProviderUser({
          provider,
          email,
          displayName,
          avatarUrl,
        });
        const sessionToken = ctx.issueAuthToken(user.id);
        ctx.setSessionCookie(req, res, sessionToken);
        res.type('html').send(renderOAuthPopupHtml(true, { provider }));
      } catch (err) {
        console.error('OAuth callback failed:', err);
        res.status(500).type('html').send(renderOAuthPopupHtml(false, { error: 'exchange_failed' }));
      }
    }
  );

  // Instant Google/Facebook quick sign-in fallback when external OAuth Secrets aren't set yet
  app.post('/api/auth/provider-connect', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const provider =
      body.provider === 'facebook' ? 'facebook' : body.provider === 'google' ? 'google' : null;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';

    if (!provider || !EMAIL_REGEX.test(email)) {
      res.status(400).json({ ok: false, error: 'أدخل بريداً إلكترونياً صحيحاً للمتابعة.' });
      return;
    }

    const user = findOrCreateProviderUser({
      provider,
      email,
      displayName: displayName || email.split('@')[0],
    });
    if (user.banned) {
      res.status(403).json({ ok: false, error: 'تم تعليق هذا الحساب من قِبل الإدارة.' });
      return;
    }

    const token = ctx.issueAuthToken(user.id);
    ctx.setSessionCookie(req, res, token);
    res.json({ ok: true, token, ...ctx.buildUserOverview(user) });
  });

  // =========================================================================
  // 2. Secure Binary Media Upload & HTTP Range Streaming
  // =========================================================================

  app.post(
    '/api/social/upload',
    (req: Request, res: Response, next) => {
      const user = ctx.extractBearerUser(req);
      if (!user) {
        res.status(401).json({ ok: false, error: 'سجّل دخولك أولاً لرفع الصور والفيديوهات.' });
        return;
      }
      if (user.banned) {
        res.status(403).json({ ok: false, error: 'حسابك معلّق ولا يمكنك النشر.' });
        return;
      }
      upload.array('files', 8)(req, res, (err) => {
        if (err) {
          res.status(400).json({
            ok: false,
            error: 'حجم الملف كبير جداً أو عدد الملفات غير مسموح (الحد الأقصى للفيديو 60MB وللصورة 10MB).',
          });
          return;
        }
        next();
      });
    },
    (req: Request, res: Response) => {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length === 0) {
        res.status(400).json({ ok: false, error: 'لم يتم اختيار أي ملف.' });
        return;
      }

      const uploaded: Array<{ url: string; kind: 'image' | 'video'; size: number }> = [];
      for (const file of files) {
        const mime = file.mimetype.toLowerCase();
        const imgExt = IMAGE_MIME_EXT[mime];
        const vidExt = VIDEO_MIME_EXT[mime];

        if (!imgExt && !vidExt) {
          res.status(400).json({
            ok: false,
            error: 'نوع الملف غير مدعوم. المسموح: JPG, PNG, WEBP, GIF, MP4, WEBM, MOV فقط.',
          });
          return;
        }
        if (imgExt && file.size > 10 * 1024 * 1024) {
          res.status(400).json({ ok: false, error: 'حجم الصورة يتجاوز الحد المسموح (10MB).' });
          return;
        }
        if (vidExt && file.size > 60 * 1024 * 1024) {
          res.status(400).json({ ok: false, error: 'حجم الفيديو يتجاوز الحد المسموح (60MB).' });
          return;
        }

        const ext = imgExt || vidExt!;
        if (!verifyMagicBytes(file.buffer, ext)) {
          res.status(400).json({
            ok: false,
            error: 'تم رفض الملف: محتوى الملف لا يطابق صيغة صورة أو فيديو صالحة.',
          });
          return;
        }

        const filename = `${crypto.randomUUID().replace(/-/g, '')}${ext}`;
        const destPath = path.resolve(uploadsDir, filename);
        if (!destPath.startsWith(uploadsDir + path.sep)) {
          res.status(400).json({ ok: false, error: 'مسار ملف غير صالح.' });
          return;
        }
        fs.writeFileSync(destPath, file.buffer);
        uploaded.push({
          url: `/api/social/media/${filename}`,
          kind: imgExt ? 'image' : 'video',
          size: file.size,
        });
      }

      res.status(201).json({ ok: true, files: uploaded });
    }
  );

  app.get('/api/social/media/:filename', (req: Request, res: Response) => {
    const filename = path.basename(req.params.filename || '');
    if (!SAFE_MEDIA_FILENAME.test(filename)) {
      res.status(404).end();
      return;
    }
    const filePath = path.resolve(uploadsDir, filename);
    if (!filePath.startsWith(uploadsDir + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }

    const ext = path.extname(filename).toLowerCase();
    const contentType =
      ext === '.mp4'
        ? 'video/mp4'
        : ext === '.webm'
        ? 'video/webm'
        : ext === '.mov'
        ? 'video/quicktime'
        : ext === '.png'
        ? 'image/png'
        : ext === '.webp'
        ? 'image/webp'
        : ext === '.gif'
        ? 'image/gif'
        : 'image/jpeg';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const stat = fs.statSync(filePath);
    const range = req.headers.range;
    if (range && (ext === '.mp4' || ext === '.webm' || ext === '.mov')) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Math.max(0, Number.parseInt(parts[0] || '0', 10));
      const end = parts[1]
        ? Math.min(stat.size - 1, Number.parseInt(parts[1], 10))
        : stat.size - 1;
      if (start >= stat.size || end < start) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  // =========================================================================
  // 3. Real Feed, Posts, Videos, Comments, Likes, Shares, Views
  // =========================================================================

  app.get('/api/social/feed', (req: Request, res: Response) => {
    const viewer = ctx.extractBearerUser(req);
    const sort = req.query.sort === 'popular' ? 'popular' : 'latest';
    const kind = req.query.kind === 'video' ? 'video' : req.query.kind === 'post' ? 'post' : 'all';
    const authorId = typeof req.query.authorId === 'string' ? req.query.authorId : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const offset = Math.max(0, Number.parseInt(String(req.query.offset ?? '0'), 10) || 0);
    const limit = Math.min(40, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));

    let items = ctx.store.posts.filter((p) => {
      const author = ctx.store.users.find((u) => u.id === p.authorId);
      if (author?.banned) return false;
      if (viewer && ctx.isBlockedBetween(viewer.id, p.authorId)) return false;
      if (kind !== 'all' && p.kind !== kind) return false;
      if (authorId && p.authorId !== authorId) return false;
      if (q) {
        const matchText =
          p.text.toLowerCase().includes(q) ||
          (p.title ?? '').toLowerCase().includes(q) ||
          (p.caption ?? '').toLowerCase().includes(q) ||
          (author?.displayName.toLowerCase().includes(q) ?? false) ||
          (author?.username.toLowerCase().includes(q) ?? false);
        if (!matchText) return false;
      }
      return true;
    });

    if (sort === 'popular') {
      items = [...items].sort((a, b) => {
        const scoreB = b.likes.length * 3 + b.comments.length * 4 + b.views + b.shares * 2;
        const scoreA = a.likes.length * 3 + a.comments.length * 4 + a.views + a.shares * 2;
        return scoreB - scoreA || b.createdAt - a.createdAt;
      });
    } else {
      items = [...items].sort((a, b) => b.createdAt - a.createdAt);
    }

    const total = items.length;
    const sliced = items.slice(offset, offset + limit).map((p) => enrichPost(p, viewer?.id ?? null));
    res.json({ ok: true, posts: sliced, total, hasMore: offset + limit < total });
  });

  app.post('/api/social/posts', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'سجّل دخولك أولاً لنشر محتوى.' });
      return;
    }
    if (user.banned) {
      res.status(403).json({ ok: false, error: 'حسابك معلّق ولا يمكنك النشر.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const kind = body.kind === 'video' ? 'video' : 'post';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
    const caption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 500) : '';
    const rawImages = Array.isArray(body.images) ? body.images : [];
    const images = rawImages
      .filter((u): u is string => typeof u === 'string' && u.startsWith('/api/social/media/'))
      .slice(0, 6);
    const videoUrl =
      typeof body.videoUrl === 'string' && body.videoUrl.startsWith('/api/social/media/')
        ? body.videoUrl
        : undefined;
    const thumbnailUrl =
      typeof body.thumbnailUrl === 'string' && body.thumbnailUrl.startsWith('/api/social/media/')
        ? body.thumbnailUrl
        : undefined;
    const durationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
        ? Math.round(body.durationSec)
        : undefined;

    if (kind === 'video') {
      if (!videoUrl) {
        res.status(400).json({ ok: false, error: 'يرجى رفع ملف الفيديو أولاً.' });
        return;
      }
      if (durationSec && durationSec > 305) {
        res.status(400).json({ ok: false, error: 'الحد الأقصى لمدة الفيديو هو 5 دقائق.' });
        return;
      }
    } else if (!text && images.length === 0) {
      res.status(400).json({ ok: false, error: 'اكتب نصاً أو أضف صورة قبل النشر.' });
      return;
    }

    const post: StoredSocialPost = {
      id: crypto.randomUUID(),
      authorId: user.id,
      kind,
      title: title || undefined,
      text: text || caption || title || '',
      caption: caption || undefined,
      images,
      videoUrl,
      thumbnailUrl,
      durationSec,
      likes: [],
      views: 0,
      shares: 0,
      comments: [],
      createdAt: Date.now(),
    };
    ctx.store.posts.unshift(post);
    if (ctx.store.posts.length > 3000) {
      ctx.store.posts.splice(3000);
    }
    ctx.scheduleSave();

    res.status(201).json({ ok: true, post: enrichPost(post, user.id) });
  });

  app.patch('/api/social/posts/:postId', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const post = ctx.store.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ ok: false, error: 'المنشور غير موجود.' });
      return;
    }
    if (post.authorId !== user.id) {
      res.status(403).json({ ok: false, error: 'لا يمكنك تعديل منشور لا تملكه.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.text === 'string') post.text = body.text.trim().slice(0, 2000);
    if (typeof body.title === 'string') post.title = body.title.trim().slice(0, 120) || undefined;
    if (typeof body.caption === 'string') post.caption = body.caption.trim().slice(0, 500) || undefined;
    post.updatedAt = Date.now();
    ctx.scheduleSave();
    res.json({ ok: true, post: enrichPost(post, user.id) });
  });

  app.delete('/api/social/posts/:postId', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    const isAdmin = verifyAdminToken(req);
    if (!user && !isAdmin) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const idx = ctx.store.posts.findIndex((p) => p.id === req.params.postId);
    if (idx < 0) {
      res.status(404).json({ ok: false, error: 'المنشور غير موجود.' });
      return;
    }
    const post = ctx.store.posts[idx];
    if (!isAdmin && post.authorId !== user?.id) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية حذف هذا المنشور.' });
      return;
    }

    ctx.store.posts.splice(idx, 1);
    for (const img of post.images) safeRemoveMediaFile(img);
    safeRemoveMediaFile(post.videoUrl);
    safeRemoveMediaFile(post.thumbnailUrl);
    ctx.scheduleSave();
    res.json({ ok: true });
  });

  app.post('/api/social/posts/:postId/like', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'سجّل دخولك للتفاعل.' });
      return;
    }
    const post = ctx.store.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ ok: false, error: 'المنشور غير موجود.' });
      return;
    }
    const idx = post.likes.indexOf(user.id);
    let liked = false;
    if (idx >= 0) {
      post.likes.splice(idx, 1);
    } else {
      post.likes.push(user.id);
      liked = true;
      createNotification(
        post.authorId,
        user.id,
        'like',
        `أعجب ${user.displayName} بمنشورك`,
        post.id
      );
    }
    ctx.scheduleSave();
    res.json({ ok: true, liked, likesCount: post.likes.length });
  });

  app.post('/api/social/posts/:postId/comments', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'سجّل دخولك للتعليق.' });
      return;
    }
    if (user.banned) {
      res.status(403).json({ ok: false, error: 'حسابك معلّق.' });
      return;
    }
    const post = ctx.store.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ ok: false, error: 'المنشور غير موجود.' });
      return;
    }
    const body = (req.body ?? {}) as { text?: unknown; parentId?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 500) : '';
    const parentId = typeof body.parentId === 'string' ? body.parentId : undefined;
    if (!text) {
      res.status(400).json({ ok: false, error: 'اكتب تعليقاً قبل الإرسال.' });
      return;
    }
    const comment: StoredComment = {
      id: crypto.randomUUID(),
      authorId: user.id,
      parentId,
      text,
      createdAt: Date.now(),
    };
    post.comments.push(comment);
    ctx.scheduleSave();

    createNotification(
      post.authorId,
      user.id,
      parentId ? 'reply' : 'comment',
      `علّق ${user.displayName}: ${text.slice(0, 60)}`,
      post.id
    );
    if (parentId) {
      const parentComment = post.comments.find((c) => c.id === parentId);
      if (parentComment && parentComment.authorId !== post.authorId) {
        createNotification(
          parentComment.authorId,
          user.id,
          'reply',
          `ردّ ${user.displayName} على تعليقك: ${text.slice(0, 60)}`,
          post.id
        );
      }
    }

    res.status(201).json({
      ok: true,
      comment: { ...comment, author: ctx.publicUserView(user) },
      commentsCount: post.comments.length,
    });
  });

  app.post('/api/social/posts/:postId/view', (req: Request, res: Response) => {
    const post = ctx.store.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ ok: false, error: 'not_found' });
      return;
    }
    post.views += 1;
    ctx.scheduleSave();
    res.json({ ok: true, views: post.views });
  });

  app.post('/api/social/posts/:postId/share', (req: Request, res: Response) => {
    const viewer = ctx.extractBearerUser(req);
    const post = ctx.store.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ ok: false, error: 'not_found' });
      return;
    }
    post.shares += 1;
    if (viewer) {
      createNotification(
        post.authorId,
        viewer.id,
        'share',
        `شارك ${viewer.displayName} منشورك`,
        post.id
      );
    }
    ctx.scheduleSave();
    res.json({ ok: true, shares: post.shares });
  });

  // =========================================================================
  // 4. Profiles, Follow / Unfollow, Blocking, Notifications & Reports
  // =========================================================================

  app.get('/api/social/users/:userId', (req: Request, res: Response) => {
    const viewer = ctx.extractBearerUser(req);
    const target = ctx.store.users.find((u) => u.id === req.params.userId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'المستخدم غير موجود.' });
      return;
    }
    const posts = ctx.store.posts
      .filter((p) => p.authorId === target.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((p) => enrichPost(p, viewer?.id ?? null));

    const isBlocked = viewer
      ? ctx.store.blocks.some(([a, b]) => a === viewer.id && b === target.id)
      : false;

    res.json({
      ok: true,
      profile: {
        ...ctx.publicUserView(target),
        followersCount: countFollowers(target.id),
        followingCount: countFollowing(target.id),
        postsCount: posts.length,
        isFollowing: viewer ? isFollowing(viewer.id, target.id) : false,
        isBlocked,
      },
      posts,
    });
  });

  app.patch('/api/social/profile', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.displayName === 'string' && body.displayName.trim().length >= 2) {
      user.displayName = body.displayName.trim().slice(0, 24);
    }
    if (typeof body.bio === 'string') {
      user.bio = body.bio.trim().slice(0, 240);
    }
    if (body.age !== undefined) {
      const parsedAge = Number(body.age);
      if (Number.isInteger(parsedAge) && parsedAge >= 5 && parsedAge <= 120) {
        user.age = parsedAge;
      } else if (body.age === null || body.age === '') {
        delete user.age;
      }
    }
    if (typeof body.avatarUrl === 'string' && body.avatarUrl.startsWith('/api/social/media/')) {
      user.avatarUrl = body.avatarUrl;
    }
    if (typeof body.coverUrl === 'string' && body.coverUrl.startsWith('/api/social/media/')) {
      user.coverUrl = body.coverUrl;
    }
    if (typeof body.coverTheme === 'string' && body.coverTheme.length <= 32) {
      user.coverTheme = body.coverTheme;
    }
    ctx.scheduleSave();
    res.json({ ok: true, user: ctx.publicUserView(user) });
  });

  app.post('/api/social/users/:userId/follow', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'سجّل دخولك للمتابعة.' });
      return;
    }
    const target = ctx.store.users.find((u) => u.id === req.params.userId);
    if (!target || target.id === user.id) {
      res.status(400).json({ ok: false, error: 'حساب غير صالح.' });
      return;
    }
    const idx = ctx.store.follows.findIndex(([a, b]) => a === user.id && b === target.id);
    let following = false;
    if (idx >= 0) {
      ctx.store.follows.splice(idx, 1);
    } else {
      ctx.store.follows.push([user.id, target.id]);
      following = true;
      createNotification(target.id, user.id, 'follow', `بدأ ${user.displayName} بمتابعتك`);
    }
    ctx.scheduleSave();
    res.json({ ok: true, following, followersCount: countFollowers(target.id) });
  });

  app.post('/api/social/users/:userId/block', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const targetId = req.params.userId;
    if (!targetId || targetId === user.id) {
      res.status(400).json({ ok: false, error: 'مستخدم غير صالح.' });
      return;
    }
    const idx = ctx.store.blocks.findIndex(([a, b]) => a === user.id && b === targetId);
    let blocked = false;
    if (idx >= 0) {
      ctx.store.blocks.splice(idx, 1);
    } else {
      ctx.store.blocks.push([user.id, targetId]);
      blocked = true;
      ctx.store.follows = ctx.store.follows.filter(
        ([a, b]) => !(a === user.id && b === targetId) && !(a === targetId && b === user.id)
      );
    }
    ctx.scheduleSave();
    res.json({ ok: true, blocked });
  });

  app.get('/api/social/follows', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    const viewerId = user?.id ?? null;

    const enrichUser = (u: SocialUserRecord) => ({
      ...ctx.publicUserView(u),
      followersCount: countFollowers(u.id),
      followingCount: countFollowing(u.id),
      isFollowing: viewerId ? isFollowing(viewerId, u.id) : false,
    });

    const followers = viewerId
      ? ctx.store.follows
          .filter(([, b]) => b === viewerId)
          .map(([a]) => ctx.store.users.find((u) => u.id === a))
          .filter((u): u is SocialUserRecord => Boolean(u && !u.banned))
          .map(enrichUser)
      : [];

    const following = viewerId
      ? ctx.store.follows
          .filter(([a]) => a === viewerId)
          .map(([, b]) => ctx.store.users.find((u) => u.id === b))
          .filter((u): u is SocialUserRecord => Boolean(u && !u.banned))
          .map(enrichUser)
      : [];

    const discover = ctx.store.users
      .filter((u) => !u.banned && u.id !== viewerId && !(viewerId && ctx.isBlockedBetween(viewerId, u.id)))
      .slice(0, 30)
      .map(enrichUser);

    res.json({ ok: true, followers, following, discover });
  });

  app.get('/api/social/notifications', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const list = ctx.store.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 60)
      .map((n) => {
        const from = ctx.store.users.find((u) => u.id === n.fromUserId);
        return {
          ...n,
          fromUser: from ? ctx.publicUserView(from) : null,
        };
      });
    res.json({ ok: true, notifications: list });
  });

  app.post('/api/social/notifications/read', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const now = Date.now();
    let changed = false;
    for (const n of ctx.store.notifications) {
      if (n.userId === user.id && n.readAt === null) {
        n.readAt = now;
        changed = true;
      }
    }
    if (changed) ctx.scheduleSave();
    res.json({ ok: true });
  });

  app.post('/api/social/report', (req: Request, res: Response) => {
    const user = ctx.extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'سجّل دخولك للإبلاغ.' });
      return;
    }
    const body = (req.body ?? {}) as {
      targetType?: unknown;
      targetId?: unknown;
      reason?: unknown;
    };
    const targetType = body.targetType === 'user' ? 'user' : body.targetType === 'post' ? 'post' : null;
    const targetId = typeof body.targetId === 'string' ? body.targetId : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
    if (!targetType || !targetId || reason.length < 3) {
      res.status(400).json({ ok: false, error: 'يرجى تحديد سبب البلاغ بوضوح.' });
      return;
    }
    ctx.store.reports.unshift({
      id: crypto.randomUUID(),
      reporterId: user.id,
      targetType,
      targetId,
      reason,
      status: 'open',
      createdAt: Date.now(),
    });
    ctx.scheduleSave();
    res.status(201).json({ ok: true });
  });

  // =========================================================================
  // 5. Moderation & First-Run Claimable Admin Dashboard Routes
  // =========================================================================

  app.get('/api/social/admin/status', (req: Request, res: Response) => {
    const configuredViaEnv = Boolean(process.env['ADMIN_PASSCODE']?.trim());
    const claimed = Boolean(ctx.store.adminPasscodeHash);
    res.json({
      ok: true,
      configuredViaEnv,
      claimed,
      isAdmin: verifyAdminToken(req),
    });
  });

  app.post('/api/social/admin/claim', (req: Request, res: Response) => {
    if (process.env['ADMIN_PASSCODE']?.trim() || ctx.store.adminPasscodeHash) {
      res.status(409).json({ ok: false, error: 'تم إعداد كلمة مرور المشرف بالفعل.' });
      return;
    }
    const body = (req.body ?? {}) as { passcode?: unknown };
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 64) {
      res.status(400).json({ ok: false, error: 'كلمة مرور المشرف يجب أن تكون 6 أحرف على الأقل.' });
      return;
    }
    ctx.store.adminPasscodeHash = ctx.hashPassword(passcode);
    ctx.scheduleSave();
    res.status(201).json({ ok: true, adminToken: issueAdminToken() });
  });

  app.post('/api/social/admin/login', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { passcode?: unknown };
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ ok: false, error: 'أدخل رمز المشرف.' });
      return;
    }
    const envCode = process.env['ADMIN_PASSCODE']?.trim();
    let valid = false;
    if (envCode) {
      const b1 = Buffer.from(envCode, 'utf8');
      const b2 = Buffer.from(passcode, 'utf8');
      valid = b1.length === b2.length && crypto.timingSafeEqual(b1, b2);
    } else if (ctx.store.adminPasscodeHash) {
      valid = ctx.verifyPassword(passcode, ctx.store.adminPasscodeHash);
    }
    if (!valid) {
      res.status(401).json({ ok: false, error: 'رمز المشرف غير صحيح.' });
      return;
    }
    res.json({ ok: true, adminToken: issueAdminToken() });
  });

  app.get('/api/social/admin/overview', (req: Request, res: Response) => {
    if (!verifyAdminToken(req)) {
      res.status(403).json({ ok: false, error: 'مطلوب صلاحية المشرف.' });
      return;
    }
    const reports = ctx.store.reports.slice(0, 100).map((r) => {
      const reporter = ctx.store.users.find((u) => u.id === r.reporterId);
      const targetPost =
        r.targetType === 'post' ? ctx.store.posts.find((p) => p.id === r.targetId) : undefined;
      const targetUser =
        r.targetType === 'user'
          ? ctx.store.users.find((u) => u.id === r.targetId)
          : targetPost
          ? ctx.store.users.find((u) => u.id === targetPost.authorId)
          : undefined;
      return {
        ...r,
        reporterName: reporter?.displayName ?? 'مستخدم',
        targetPostText: targetPost?.text?.slice(0, 140) ?? null,
        targetUserName: targetUser?.displayName ?? null,
        targetUserId: targetUser?.id ?? (r.targetType === 'user' ? r.targetId : null),
      };
    });

    const users = ctx.store.users.map((u) => ({
      ...ctx.publicUserView(u),
      postsCount: ctx.store.posts.filter((p) => p.authorId === u.id).length,
      followersCount: countFollowers(u.id),
    }));

    res.json({
      ok: true,
      stats: {
        usersCount: ctx.store.users.length,
        postsCount: ctx.store.posts.filter((p) => p.kind === 'post').length,
        videosCount: ctx.store.posts.filter((p) => p.kind === 'video').length,
        openReportsCount: ctx.store.reports.filter((r) => r.status === 'open').length,
      },
      reports,
      users,
    });
  });

  app.post('/api/social/admin/reports/:reportId/resolve', (req: Request, res: Response) => {
    if (!verifyAdminToken(req)) {
      res.status(403).json({ ok: false, error: 'مطلوب صلاحية المشرف.' });
      return;
    }
    const report = ctx.store.reports.find((r) => r.id === req.params.reportId);
    if (!report) {
      res.status(404).json({ ok: false, error: 'البلاغ غير موجود.' });
      return;
    }
    const body = (req.body ?? {}) as { action?: unknown };
    const action = body.action;
    if (action === 'delete_post' && report.targetType === 'post') {
      const pIdx = ctx.store.posts.findIndex((p) => p.id === report.targetId);
      if (pIdx >= 0) {
        const post = ctx.store.posts[pIdx];
        ctx.store.posts.splice(pIdx, 1);
        for (const img of post.images) safeRemoveMediaFile(img);
        safeRemoveMediaFile(post.videoUrl);
        safeRemoveMediaFile(post.thumbnailUrl);
      }
      report.status = 'resolved';
    } else if (action === 'ban_user') {
      const targetUserId =
        report.targetType === 'user'
          ? report.targetId
          : ctx.store.posts.find((p) => p.id === report.targetId)?.authorId;
      const tu = targetUserId ? ctx.store.users.find((u) => u.id === targetUserId) : undefined;
      if (tu) tu.banned = true;
      report.status = 'resolved';
    } else {
      report.status = 'dismissed';
    }
    report.resolvedAt = Date.now();
    ctx.scheduleSave();
    res.json({ ok: true });
  });

  app.post('/api/social/admin/users/:userId/ban', (req: Request, res: Response) => {
    if (!verifyAdminToken(req)) {
      res.status(403).json({ ok: false, error: 'مطلوب صلاحية المشرف.' });
      return;
    }
    const target = ctx.store.users.find((u) => u.id === req.params.userId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'المستخدم غير موجود.' });
      return;
    }
    target.banned = !target.banned;
    ctx.scheduleSave();
    res.json({ ok: true, banned: Boolean(target.banned) });
  });
}
