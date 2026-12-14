import { Router } from 'express';
import { hashPassword, requireAdmin, requireAuth } from '../auth.js';
import db from '../db.js';
import { httpError } from '../errors.js';
import { listLoans, parseLoanStatus } from '../loan-query.js';
import { paginationMeta, parsePagination } from '../pagination.js';
import {
  parseEmail,
  parseId,
  parsePassword,
  requireObjectBody,
  requireText,
} from '../validation.js';

const router = Router();

const MEMBER_COLUMNS = 'id, name, email, role, created_at AS createdAt';

function findMemberOrThrow(id) {
  const member = db.prepare(`SELECT ${MEMBER_COLUMNS} FROM members WHERE id = ?`).get(id);
  if (!member) throw httpError(404, '会员不存在');
  return member;
}

function parseRole(value, defaultValue) {
  if (value === undefined) return defaultValue;
  if (value !== 'member' && value !== 'admin') {
    throw httpError(400, 'role 只能是 member 或 admin');
  }
  return value;
}

function countAdmins() {
  return db.prepare("SELECT COUNT(*) AS count FROM members WHERE role = 'admin'").get().count;
}

// GET /members/:id/loans?status=&page=1&pageSize=10：某会员的借阅历史（本人或管理员）
router.get('/:id/loans', requireAuth, (req, res) => {
  const id = parseId(req.params.id, '会员 id');
  if (req.user.role !== 'admin' && req.user.id !== id) {
    throw httpError(403, '只能查看自己的借阅记录');
  }
  findMemberOrThrow(id);
  const status = parseLoanStatus(req.query.status);
  const { page, pageSize, offset } = parsePagination(req.query);
  res.json(listLoans({ status, memberId: id, page, pageSize, offset }));
});

// 以下所有 /members 接口仅管理员可用
router.use(requireAuth, requireAdmin);

// GET /members?page=1&pageSize=10
router.get('/', (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM members').get();
  const rows = db
    .prepare(`SELECT ${MEMBER_COLUMNS} FROM members ORDER BY id LIMIT ? OFFSET ?`)
    .all(pageSize, offset);
  res.json({ data: rows, pagination: paginationMeta(total, page, pageSize) });
});

// GET /members/:id
router.get('/:id', (req, res) => {
  const id = parseId(req.params.id, '会员 id');
  res.json(findMemberOrThrow(id));
});

// POST /members  { name, email, password, role? }
router.post('/', (req, res) => {
  const body = requireObjectBody(req.body);
  const name = requireText(body.name, 'name', { maxLength: 100 });
  const email = parseEmail(body.email);
  const password = parsePassword(body.password);
  const role = parseRole(body.role, 'member');

  const existing = db.prepare('SELECT id FROM members WHERE email = ?').get(email);
  if (existing) throw httpError(409, '邮箱已被注册');

  const info = db
    .prepare('INSERT INTO members (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name, email, hashPassword(password), role);
  res.status(201).json(findMemberOrThrow(Number(info.lastInsertRowid)));
});

// PATCH /members/:id  { name?, email?, role?, password? }
router.patch('/:id', (req, res) => {
  const id = parseId(req.params.id, '会员 id');
  const existing = db
    .prepare('SELECT id, name, email, role, password_hash FROM members WHERE id = ?')
    .get(id);
  if (!existing) throw httpError(404, '会员不存在');

  const body = requireObjectBody(req.body);
  const next = {
    name: existing.name,
    email: existing.email,
    role: existing.role,
    passwordHash: existing.password_hash,
  };
  let hasChanges = false;

  if (body.name !== undefined) {
    next.name = requireText(body.name, 'name', { maxLength: 100 });
    hasChanges = true;
  }
  if (body.email !== undefined) {
    next.email = parseEmail(body.email);
    const duplicate = db
      .prepare('SELECT id FROM members WHERE email = ? AND id <> ?')
      .get(next.email, id);
    if (duplicate) throw httpError(409, '邮箱已被注册');
    hasChanges = true;
  }
  if (body.role !== undefined) {
    next.role = parseRole(body.role);
    hasChanges = true;
  }
  if (body.password !== undefined) {
    next.passwordHash = hashPassword(parsePassword(body.password));
    hasChanges = true;
  }
  if (!hasChanges) {
    throw httpError(400, '没有可更新的字段（name、email、role、password）');
  }

  if (existing.role === 'admin' && next.role !== 'admin' && countAdmins() <= 1) {
    throw httpError(409, '至少保留一名管理员');
  }

  db.prepare(
    'UPDATE members SET name = ?, email = ?, role = ?, password_hash = ? WHERE id = ?'
  ).run(next.name, next.email, next.role, next.passwordHash, id);
  res.json(findMemberOrThrow(id));
});

// DELETE /members/:id：不能删自己、不能删最后一名管理员、有借阅历史的不能删
router.delete('/:id', (req, res) => {
  const id = parseId(req.params.id, '会员 id');
  const existing = db.prepare('SELECT id, role FROM members WHERE id = ?').get(id);
  if (!existing) throw httpError(404, '会员不存在');

  if (id === req.user.id) {
    throw httpError(409, '不能删除当前登录的管理员账号');
  }
  if (existing.role === 'admin' && countAdmins() <= 1) {
    throw httpError(409, '至少保留一名管理员');
  }

  const { count } = db
    .prepare('SELECT COUNT(*) AS count FROM loans WHERE member_id = ?')
    .get(id);
  if (count > 0) {
    throw httpError(409, '该会员存在借阅记录，无法删除');
  }

  db.prepare('DELETE FROM members WHERE id = ?').run(id);
  res.json({ ok: true });
});

export default router;
