import db from './db.js';
import { httpError } from './errors.js';
import { paginationMeta } from './pagination.js';

export function parseLoanStatus(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !['active', 'overdue', 'returned'].includes(value)) {
    throw httpError(400, 'status 只能是 active、overdue 或 returned');
  }
  return value;
}

// 借阅列表查询，/loans 和 /members/:id/loans 共用
export function listLoans({ status, memberId, page, pageSize, offset }) {
  // 条件动态拼接，但值一律走占位符，绝不把用户输入直接拼进 SQL
  const conditions = [];
  const params = [];

  if (status === 'active') conditions.push('l.returned_at IS NULL');
  if (status === 'overdue') {
    conditions.push("l.returned_at IS NULL AND l.due_at < datetime('now')");
  }
  if (status === 'returned') conditions.push('l.returned_at IS NOT NULL');
  if (memberId !== undefined) {
    conditions.push('l.member_id = ?');
    params.push(memberId);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const { total } = db
    .prepare(`SELECT COUNT(*) AS total FROM loans l ${where}`)
    .get(...params);

  const rows = db
    .prepare(
      `SELECT
         l.id,
         l.book_instance_id AS bookInstanceId,
         b.title AS bookTitle,
         l.member_id AS memberId,
         m.name AS memberName,
         l.borrowed_at AS borrowedAt,
         l.due_at AS dueAt,
         l.returned_at AS returnedAt,
         CASE
           WHEN l.returned_at IS NOT NULL THEN 'returned'
           WHEN l.due_at < datetime('now') THEN 'overdue'
           ELSE 'active'
         END AS status
       FROM loans l
       JOIN book_instances bi ON bi.id = l.book_instance_id
       JOIN books b ON b.id = bi.book_id
       JOIN members m ON m.id = l.member_id
       ${where}
       ORDER BY l.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset);

  return {
    data: rows,
    pagination: paginationMeta(total, page, pageSize),
  };
}
