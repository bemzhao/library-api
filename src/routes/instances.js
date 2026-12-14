import { Router } from 'express';
import { requireAdmin, requireAuth } from '../auth.js';
import db from '../db.js';
import { httpError } from '../errors.js';
import { parseId, requireObjectBody, requireText } from '../validation.js';

const router = Router();

function findInstanceOrThrow(id) {
  const instance = db
    .prepare('SELECT id, book_id AS bookId, status FROM book_instances WHERE id = ?')
    .get(id);
  if (!instance) throw httpError(404, '副本不存在');
  return instance;
}

// PATCH /book-instances/:id  { status: "available" | "lost" }
// 借出/归还只能通过 /loans 流程，避免状态和借阅记录对不上
router.patch('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id, '副本 id');
  const instance = findInstanceOrThrow(id);
  const body = requireObjectBody(req.body);
  const status = requireText(body.status, 'status', { maxLength: 20 });

  if (!['available', 'lost'].includes(status)) {
    throw httpError(400, 'status 只能是 available 或 lost');
  }

  const activeLoan = db
    .prepare('SELECT id FROM loans WHERE book_instance_id = ? AND returned_at IS NULL')
    .get(id);
  if (activeLoan) {
    throw httpError(409, '该副本有未归还的借阅，无法修改状态');
  }

  db.prepare('UPDATE book_instances SET status = ? WHERE id = ?').run(status, id);
  res.json({ id: instance.id, bookId: instance.bookId, status });
});

// DELETE /book-instances/:id：有借阅历史的副本不能删
router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id, '副本 id');
  findInstanceOrThrow(id);

  const { count } = db
    .prepare('SELECT COUNT(*) AS count FROM loans WHERE book_instance_id = ?')
    .get(id);
  if (count > 0) {
    throw httpError(409, '该副本存在借阅记录，无法删除');
  }

  db.prepare('DELETE FROM book_instances WHERE id = ?').run(id);
  res.json({ ok: true });
});

export default router;
