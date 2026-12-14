import { Router } from 'express';
import db from '../db.js';
import {
  hashPassword,
  publicUser,
  requireAuth,
  signToken,
  verifyPassword,
} from '../auth.js';
import { httpError } from '../errors.js';
import {
  parseEmail,
  parsePassword,
  requireObjectBody,
  requireText,
} from '../validation.js';

const router = Router();

const USER_COLUMNS = 'id, name, email, role';

function findUserById(id) {
  return db.prepare(`SELECT ${USER_COLUMNS} FROM members WHERE id = ?`).get(id);
}

// POST /auth/register  { name, email, password }：公开注册只能是普通会员
router.post('/register', (req, res) => {
  const body = requireObjectBody(req.body);
  const name = requireText(body.name, 'name', { maxLength: 100 });
  const email = parseEmail(body.email);
  const password = parsePassword(body.password);

  const existing = db.prepare('SELECT id FROM members WHERE email = ?').get(email);
  if (existing) throw httpError(409, '邮箱已被注册');

  const info = db
    .prepare(
      "INSERT INTO members (name, email, password_hash, role) VALUES (?, ?, ?, 'member')"
    )
    .run(name, email, hashPassword(password));

  const user = findUserById(Number(info.lastInsertRowid));
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

// POST /auth/login  { email, password }
router.post('/login', (req, res) => {
  const body = requireObjectBody(req.body);
  const email = parseEmail(body.email);
  if (typeof body.password !== 'string' || body.password.length === 0) {
    throw httpError(400, 'password 不能为空');
  }

  const row = db.prepare('SELECT * FROM members WHERE email = ?').get(email);
  // 邮箱不存在和密码错误返回同一句话，避免别人探测哪些邮箱注册过
  if (!row || !verifyPassword(body.password, row.password_hash)) {
    throw httpError(401, '邮箱或密码错误');
  }

  const user = publicUser(row);
  res.json({ token: signToken(user), user });
});

// GET /auth/me：确认当前 token 对应的用户
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

export default router;
