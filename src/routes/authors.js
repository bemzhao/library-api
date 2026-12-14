import { Router } from 'express';
import { requireAdmin, requireAuth } from '../auth.js';
import db from '../db.js';
import { httpError } from '../errors.js';
import { parseId, requireObjectBody, requireText } from '../validation.js';
import { paginationMeta, parsePagination } from '../pagination.js';

const router = Router();

function findAuthorOrThrow(id) {
  const author = db.prepare('SELECT id, name FROM authors WHERE id = ?').get(id);
  if (!author) throw httpError(404, '作者不存在');
  return author;
}

// GET /authors?page=1&pageSize=10
router.get('/', (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM authors').get();
  const rows = db
    .prepare('SELECT id, name FROM authors ORDER BY id LIMIT ? OFFSET ?')
    .all(pageSize, offset);
  res.json({ data: rows, pagination: paginationMeta(total, page, pageSize) });
});

// GET /authors/:id
router.get('/:id', (req, res) => {
  const id = parseId(req.params.id, '作者 id');
  res.json(findAuthorOrThrow(id));
});

// POST /authors  { name }
router.post('/', requireAuth, requireAdmin, (req, res) => {
  const body = requireObjectBody(req.body);
  const name = requireText(body.name, 'name', { maxLength: 100 });
  const info = db.prepare('INSERT INTO authors (name) VALUES (?)').run(name);
  res.status(201).json(findAuthorOrThrow(Number(info.lastInsertRowid)));
});

// PATCH /authors/:id  { name }
router.patch('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id, '作者 id');
  findAuthorOrThrow(id);
  const body = requireObjectBody(req.body);
  const name = requireText(body.name, 'name', { maxLength: 100 });
  db.prepare('UPDATE authors SET name = ? WHERE id = ?').run(name, id);
  res.json(findAuthorOrThrow(id));
});

// DELETE /authors/:id
router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id, '作者 id');
  findAuthorOrThrow(id);
  const { count } = db
    .prepare('SELECT COUNT(*) AS count FROM books WHERE author_id = ?')
    .get(id);
  if (count > 0) {
    throw httpError(409, '该作者名下还有图书，无法删除');
  }
  db.prepare('DELETE FROM authors WHERE id = ?').run(id);
  res.json({ ok: true });
});

export default router;
