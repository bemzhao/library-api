import { Router } from 'express';
import db from '../db.js';
import { httpError } from '../errors.js';
import { parsePositiveIntQuery } from '../validation.js';

const router = Router();

// 热门排行：GET /stats/popular?limit=10
router.get('/popular', (req, res) => {
  const limit = parsePositiveIntQuery(req.query.limit, 'limit') ?? 10;
  if (limit > 50) throw httpError(400, 'limit 不能超过 50');

  const rows = db
    .prepare(
      `SELECT
         b.id AS bookId,
         b.title,
         a.name AS author,
         COUNT(l.id) AS borrowCount
       FROM loans l
       JOIN book_instances bi ON bi.id = l.book_instance_id
       JOIN books b ON b.id = bi.book_id
       JOIN authors a ON a.id = b.author_id
       GROUP BY b.id, b.title, a.name
       ORDER BY borrowCount DESC, b.id ASC
       LIMIT ?`
    )
    .all(limit);

  res.json({ data: rows });
});

// 总览统计：GET /stats/overview
router.get('/overview', (req, res) => {
  const stats = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM books) AS totalBooks,
         (SELECT COUNT(*) FROM book_instances) AS totalInstances,
         (SELECT COUNT(*) FROM book_instances WHERE status = 'available') AS availableInstances,
         (SELECT COUNT(*) FROM book_instances WHERE status = 'borrowed') AS borrowedInstances,
         (SELECT COUNT(*) FROM book_instances WHERE status = 'lost') AS lostInstances,
         (SELECT COUNT(*) FROM members) AS totalMembers,
         (SELECT COUNT(*) FROM loans WHERE returned_at IS NULL) AS activeLoans,
         (SELECT COUNT(*) FROM loans WHERE returned_at IS NULL AND due_at < datetime('now')) AS overdueLoans,
         (SELECT COUNT(*) FROM loans) AS totalLoans`
    )
    .get();

  res.json(stats);
});

export default router;
