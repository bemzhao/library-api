import { Router } from 'express';
import { requireAuth } from '../auth.js';
import db from '../db.js';
import { httpError } from '../errors.js';
import { listLoans, parseLoanStatus } from '../loan-query.js';
import { parsePagination } from '../pagination.js';
import {
  optionalInt,
  parseId,
  parsePositiveIntQuery,
  requireInt,
  requireObjectBody,
} from '../validation.js';

const router = Router();

// 借书：POST /loans  { memberId?, bookInstanceId, days? }
router.post('/', requireAuth, (req, res) => {
  const body = requireObjectBody(req.body);

  // 普通会员只能给自己借（不传 memberId 默认就是自己）；管理员必须指定 memberId
  let memberId;
  if (req.user.role === 'admin') {
    memberId = requireInt(body.memberId, 'memberId', { min: 1 });
  } else if (body.memberId === undefined) {
    memberId = req.user.id;
  } else {
    memberId = requireInt(body.memberId, 'memberId', { min: 1 });
    if (memberId !== req.user.id) throw httpError(403, '只能为自己借书');
  }

  const bookInstanceId = requireInt(body.bookInstanceId, 'bookInstanceId', { min: 1 });
  const days = optionalInt(body.days, 'days', { min: 1 }) ?? 30;

  // 整个借书流程放进一个事务：任何一步抛错，前面的改动全部回滚
  const borrow = db.transaction(() => {
    const member = db.prepare('SELECT id FROM members WHERE id = ?').get(memberId);
    if (!member) throw httpError(404, '会员不存在');

    const instance = db
      .prepare('SELECT id, status FROM book_instances WHERE id = ?')
      .get(bookInstanceId);
    if (!instance) throw httpError(404, '副本不存在');

    // 先查有没有未归还的借阅，给出比数据库报错更友好的提示
    const active = db
      .prepare('SELECT id FROM loans WHERE book_instance_id = ? AND returned_at IS NULL')
      .get(bookInstanceId);
    if (active) throw httpError(409, '该副本已借出');

    // 条件更新：只有 available 才能借，防止状态被别的流程改过
    const updated = db
      .prepare(
        "UPDATE book_instances SET status = 'borrowed' WHERE id = ? AND status = 'available'"
      )
      .run(bookInstanceId);
    if (updated.changes === 0) throw httpError(409, '副本当前不可借');

    const info = db
      .prepare(
        "INSERT INTO loans (book_instance_id, member_id, due_at) VALUES (?, ?, datetime('now', ?))"
      )
      .run(bookInstanceId, memberId, `+${days} days`);

    return db.prepare('SELECT * FROM loans WHERE id = ?').get(info.lastInsertRowid);
  });

  try {
    res.status(201).json(borrow());
  } catch (err) {
    // 最后防线：并发时两个请求可能都通过了上面的检查，唯一索引只允许一个成功
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw httpError(409, '该副本已借出');
    }
    throw err;
  }
});

// 还书：POST /loans/:id/return
router.post('/:id/return', requireAuth, (req, res) => {
  const loanId = parseId(req.params.id, '借阅记录 id');

  // 更新借阅记录和副本状态必须在同一个事务里
  const returnLoan = db.transaction(() => {
    const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
    if (!loan) throw httpError(404, '借阅记录不存在');
    if (req.user.role !== 'admin' && loan.member_id !== req.user.id) {
      throw httpError(403, '只能归还自己的借阅');
    }
    if (loan.returned_at) throw httpError(409, '该记录已归还');

    // 条件更新：只有未归还的记录才能被更新
    const updated = db
      .prepare(
        "UPDATE loans SET returned_at = datetime('now') WHERE id = ? AND returned_at IS NULL"
      )
      .run(loanId);
    if (updated.changes === 0) throw httpError(409, '该记录已归还');

    db.prepare("UPDATE book_instances SET status = 'available' WHERE id = ?").run(
      loan.book_instance_id
    );

    return db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
  });

  res.json(returnLoan());
});

// 借阅列表：GET /loans?status=active|overdue|returned&memberId=1&page=1&pageSize=10
router.get('/', requireAuth, (req, res) => {
  const status = parseLoanStatus(req.query.status);
  let memberId = parsePositiveIntQuery(req.query.memberId, 'memberId');

  // 普通会员只能看自己的记录，管理员可以看全部或按 memberId 筛选
  if (req.user.role !== 'admin') {
    if (memberId !== undefined && memberId !== req.user.id) {
      throw httpError(403, '只能查看自己的借阅记录');
    }
    memberId = req.user.id;
  }

  const { page, pageSize, offset } = parsePagination(req.query);
  res.json(listLoans({ status, memberId, page, pageSize, offset }));
});

export default router;
