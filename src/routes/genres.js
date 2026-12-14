import { Router } from 'express';
import { requireAdmin, requireAuth } from '../auth.js';
import db from '../db.js';
import { httpError } from '../errors.js';
import { parseId, requireObjectBody, requireText } from '../validation.js';
import { paginationMeta, parsePagination } from '../pagination.js';

const router = Router();

function findGenreOrThrow(id) {
  const genre = db.prepare('SELECT id, name FROM genres WHERE id = ?').get(id);
  if (!genre) throw httpError(404, '分类不存在');
  return genre;
}

// GET /genres?page=1&pageSize=10
router.get('/', (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM genres').get();
  const rows = db
    .prepare('SELECT id, name FROM genres ORDER BY id LIMIT ? OFFSET ?')
    .all(pageSize, offset);
  res.json({ data: rows, pagination: paginationMeta(total, page, pageSize) });
});

// GET /genres/:id
router.get('/:id', (req, res) => {
  const id = parseId(req.params.id, '分类 id');
  res.json(findGenreOrThrow(id));
});

// POST /genres  { name }
router.post('/', requireAuth, requireAdmin, (req, res) => {
  const body = requireObjectBody(req.body);
  const name = requireText(body.name, 'name', { maxLength: 100 });
  const existing = db.prepare('SELECT id FROM genres WHERE name = ?').get(name);
  if (existing) throw httpError(409, '分类已存在');
  const info = db.prepare('INSERT INTO genres (name) VALUES (?)').run(name);
  res.status(201).json(findGenreOrThrow(Number(info.lastInsertRowid)));
});

// PATCH /genres/:id  { name }
router.patch('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id, '分类 id');
  findGenreOrThrow(id);
  const body = requireObjectBody(req.body);
  const name = requireText(body.name, 'name', { maxLength: 100 });
  const duplicate = db
    .prepare('SELECT id FROM genres WHERE name = ? AND id <> ?')
    .get(name, id);
  if (duplicate) throw httpError(409, '分类已存在');
  db.prepare('UPDATE genres SET name = ? WHERE id = ?').run(name, id);
  res.json(findGenreOrThrow(id));
});

// DELETE /genres/:id：book_genres 有级联删除，会同时解除图书与分类的关联
router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id, '分类 id');
  findGenreOrThrow(id);
  db.prepare('DELETE FROM genres WHERE id = ?').run(id);
  res.json({ ok: true });
});

export default router;
