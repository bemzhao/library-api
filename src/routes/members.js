import { Router } from 'express';
import db from '../db.js';
import { httpError } from '../errors.js';
import { listLoans, parseLoanStatus } from '../loan-query.js';
import { paginationMeta, parsePagination } from '../pagination.js';
import {
  optionalText,
  parseEmail,
  parseId,
  requireObjectBody,
  requireText,
} from '../validation.js';

const router = Router();

const MEMBER_COLUMNS = 'id, name, email, created_at AS createdAt';

function findMemberOrThrow(id) {
  const member = db.prepare(`SELECT ${MEMBER_COLUMNS} FROM members WHERE id = ?`).get(id);
  if (!member) throw httpError(404, '会员不存在');
  return member;
}

// GET /members?page=1&pageSize=10
router.get('/', (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM members').get();
  const rows = db
    .prepare(`SELECT ${MEMBER_COLUMNS} FROM members ORDER BY id LIMIT ? OFFSET ?`)
    .all(pageSize, offset);
  res.json({ data: rows, pagination: paginationMeta(total, page, pageSize) });
});

// GET /members/:id/loans?status=&page=1&pageSize=10：某会员的借阅历史
router.get('/:id/loans', (req, res) => {
  const id = parseId(req.params.id, '会员 id');
  findMemberOrThrow(id);
  const status = parseLoanStatus(req.query.status);
  const { page, pageSize, offset } = parsePagination(req.query);
  res.json(listLoans({ status, memberId: id, page, pageSize, offset }));
});

// GET /members/:id
router.get('/:id', (req, res) => {
  const id = parseId(req.params.id, '会员 id');
  res.json(findMemberOrThrow(id));
});

// POST /members  { name, email }
router.post('/', (req, res) => {
  const body = requireObjectBody(req.body);
  const name = requireText(body.name, 'name', { maxLength: 100 });
  const email = parseEmail(body.email);

  const existing = db.prepare('SELECT id FROM members WHERE email = ?').get(email);
  if (existing) throw httpError(409, '邮箱已被注册');

  const info = db
    .prepare('INSERT INTO members (name, email) VALUES (?, ?)')
    .run(name, email);
  res.status(201).json(findMemberOrThrow(Number(info.lastInsertRowid)));
});

// PATCH /members/:id  { name?, email? }
router.patch('/:id', (req, res) => {
  const id = parseId(req.params.id, '会员 id');
  const existing = findMemberOrThrow(id);
  const body = requireObjectBody(req.body);

  let nextName = existing.name;
  let nextEmail = existing.email;
  let hasChanges = false;

  if (body.name !== undefined) {
    nextName = optionalText(body.name, 'name', { maxLength: 100 });
    hasChanges = true;
  }
  if (body.email !== undefined) {
    nextEmail = parseEmail(body.email);
    const duplicate = db
      .prepare('SELECT id FROM members WHERE email = ? AND id <> ?')
      .get(nextEmail, id);
    if (duplicate) throw httpError(409, '邮箱已被注册');
    hasChanges = true;
  }
  if (!hasChanges) {
    throw httpError(400, '没有可更新的字段（name、email）');
  }

  db.prepare('UPDATE members SET name = ?, email = ? WHERE id = ?').run(
    nextName,
    nextEmail,
    id
  );
  res.json(findMemberOrThrow(id));
});

// DELETE /members/:id：有借阅历史的会员不能删
router.delete('/:id', (req, res) => {
  const id = parseId(req.params.id, '会员 id');
  findMemberOrThrow(id);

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
