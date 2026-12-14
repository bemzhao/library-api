// 密码哈希、JWT 签发/校验，以及注入当前登录用户的中间件
import crypto from 'node:crypto';
import db from './db.js';
import { httpError } from './errors.js';

const JWT_SECRET = process.env.JWT_SECRET || 'library-api-dev-secret-change-me';
export const USING_DEFAULT_JWT_SECRET = !process.env.JWT_SECRET;
const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 天
const SCRYPT_KEY_LENGTH = 64;

// ---------- 密码：scrypt 加盐哈希 ----------

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!/^[0-9a-f]+$/i.test(hashHex) || hashHex.length !== SCRYPT_KEY_LENGTH * 2) {
    return false;
  }
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH);
  return crypto.timingSafeEqual(actual, expected);
}

// ---------- JWT：标准 HS256，手写一遍看清三段结构 ----------

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function signToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    sub: String(user.id),
    role: user.role,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const signingInput = `${encodeJson(header)}.${encodeJson(payload)}`;
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
}

export function verifyToken(token) {
  if (typeof token !== 'string') throw new Error('invalid token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('invalid token');

  const [encodedHeader, encodedPayload, signature] = parts;
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  // 先验签：签名不对，内容一个字都不能信
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(signingInput).digest();
  let actual;
  try {
    actual = Buffer.from(signature, 'base64url');
  } catch {
    throw new Error('invalid token');
  }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    throw new Error('invalid token');
  }

  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw new Error('invalid token');
  }

  if (header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new Error('invalid token');
  }
  if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number') {
    throw new Error('invalid token');
  }
  if (payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new Error('token expired');
  }
  return payload;
}

// 只把公开字段返回给客户端，password_hash 永远不能出去
export function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
  };
}

// ---------- 中间件 ----------

// 解析 Authorization: Bearer <token>，把用户挂到 req.user 上
export function requireAuth(req, res, next) {
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) {
    throw httpError(401, '请先登录（需要 Authorization: Bearer <token>）');
  }
  const token = authorization.slice('Bearer '.length).trim();
  if (!token) throw httpError(401, '请先登录');

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    const message =
      err.message === 'token expired' ? '登录已过期，请重新登录' : '登录凭证无效，请重新登录';
    throw httpError(401, message);
  }

  const userId = Number(payload.sub);
  const user =
    Number.isSafeInteger(userId) && userId > 0
      ? db.prepare('SELECT id, name, email, role FROM members WHERE id = ?').get(userId)
      : undefined;
  if (!user) throw httpError(401, '用户不存在，请重新登录');

  req.user = user;
  next();
}

// 必须挂在 requireAuth 后面使用
export function requireAdmin(req, res, next) {
  if (!req.user) throw httpError(401, '请先登录');
  if (req.user.role !== 'admin') throw httpError(403, '需要管理员权限');
  next();
}
