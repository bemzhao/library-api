import { Router } from 'express';
import { requireAdmin, requireAuth } from '../auth.js';
import db from '../db.js';
import { httpError } from '../errors.js';
import { paginationMeta, parsePagination } from '../pagination.js';
import {
  optionalIdArray,
  optionalInt,
  optionalText,
  parseBooleanQuery,
  parseId,
  parsePositiveIntQuery,
  parseQueryString,
  requireInt,
  requireObjectBody,
  requireText,
} from '../validation.js';

const router = Router();

function assertAuthorExists(authorId) {
  const author = db.prepare('SELECT id FROM authors WHERE id = ?').get(authorId);
  if (!author) throw httpError(400, `作者不存在：${authorId}`);
}

function assertGenresExist(genreIds) {
  if (genreIds.length === 0) return;
  const placeholders = genreIds.map(() => '?').join(', ');
  const found = new Set(
    db
      .prepare(`SELECT id FROM genres WHERE id IN (${placeholders})`)
      .all(...genreIds)
      .map((row) => row.id)
  );
  const missing = genreIds.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw httpError(400, `分类不存在：${missing.join('、')}`);
  }
}

function findBookOrThrow(id) {
  const book = db.prepare('SELECT id FROM books WHERE id = ?').get(id);
  if (!book) throw httpError(404, '图书不存在');
  return book;
}

function getBookDetail(id) {
  const book = db
    .prepare(
      `SELECT
         b.id,
         b.title,
         b.author_id AS authorId,
         a.name AS author,
         b.summary,
         b.created_at AS createdAt
       FROM books b
       JOIN authors a ON a.id = b.author_id
       WHERE b.id = ?`
    )
    .get(id);
  if (!book) throw httpError(404, '图书不存在');

  const genres = db
    .prepare(
      `SELECT g.id, g.name
       FROM book_genres bg
       JOIN genres g ON g.id = bg.genre_id
       WHERE bg.book_id = ?
       ORDER BY g.id`
    )
    .all(id);

  const instances = db
    .prepare('SELECT id, status FROM book_instances WHERE book_id = ? ORDER BY id')
    .all(id);

  return { ...book, genres, instances };
}

// GET /books?q=&genreId=&authorId=&available=&page=1&pageSize=10
router.get('/', (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);

  const qRaw = parseQueryString(req.query.q, 'q');
  let q;
  if (qRaw !== undefined) {
    q = qRaw.trim();
    if (q.length > 100) throw httpError(400, 'q 长度不能超过 100');
  }
  const genreId = parsePositiveIntQuery(req.query.genreId, 'genreId');
  const authorId = parsePositiveIntQuery(req.query.authorId, 'authorId');
  const available = parseBooleanQuery(req.query.available, 'available');

  const conditions = [];
  const params = [];

  if (q) {
    // LIKE 里的 % 和 _ 是通配符，用户输入的要转义成普通字符
    const escaped = q.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const pattern = `%${escaped}%`;
    conditions.push(
      `(b.title LIKE ? ESCAPE '\\'
        OR a.name LIKE ? ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM book_genres bg
          JOIN genres g ON g.id = bg.genre_id
          WHERE bg.book_id = b.id AND g.name LIKE ? ESCAPE '\\'
        ))`
    );
    params.push(pattern, pattern, pattern);
  }
  if (genreId !== undefined) {
    conditions.push(
      'EXISTS (SELECT 1 FROM book_genres bg WHERE bg.book_id = b.id AND bg.genre_id = ?)'
    );
    params.push(genreId);
  }
  if (authorId !== undefined) {
    conditions.push('b.author_id = ?');
    params.push(authorId);
  }
  if (available === true) {
    conditions.push(
      "EXISTS (SELECT 1 FROM book_instances bi WHERE bi.book_id = b.id AND bi.status = 'available')"
    );
  }
  if (available === false) {
    conditions.push(
      "NOT EXISTS (SELECT 1 FROM book_instances bi WHERE bi.book_id = b.id AND bi.status = 'available')"
    );
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const { total } = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM books b
       JOIN authors a ON a.id = b.author_id
       ${where}`
    )
    .get(...params);

  const rows = db
    .prepare(
      `SELECT
         b.id,
         b.title,
         a.name AS author,
         b.summary,
         (
           SELECT GROUP_CONCAT(g.name, '、')
           FROM book_genres bg
           JOIN genres g ON g.id = bg.genre_id
           WHERE bg.book_id = b.id
         ) AS genres
       FROM books b
       JOIN authors a ON a.id = b.author_id
       ${where}
       ORDER BY b.id
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset);

  res.json({
    data: rows.map((row) => ({
      ...row,
      genres: row.genres ? row.genres.split('、') : [],
    })),
    pagination: paginationMeta(total, page, pageSize),
  });
});

// GET /books/:id：含作者、分类数组、馆藏副本数组
router.get('/:id', (req, res) => {
  const id = parseId(req.params.id, '图书 id');
  res.json(getBookDetail(id));
});

// POST /books  { title, authorId, summary?, genreIds?, copies? }
router.post('/', requireAuth, requireAdmin, (req, res) => {
  const body = requireObjectBody(req.body);
  const title = requireText(body.title, 'title', { maxLength: 200 });
  const authorId = requireInt(body.authorId, 'authorId', { min: 1 });
  const summary = optionalText(body.summary, 'summary', {
    maxLength: 2000,
    allowNull: true,
  });
  const genreIds = optionalIdArray(body.genreIds, 'genreIds') ?? [];
  const copies = optionalInt(body.copies, 'copies', { min: 0, max: 100 }) ?? 1;

  // 图书、分类关联、副本要么一起成功，要么一起回滚
  const createBook = db.transaction(() => {
    assertAuthorExists(authorId);
    assertGenresExist(genreIds);

    const info = db
      .prepare('INSERT INTO books (title, author_id, summary) VALUES (?, ?, ?)')
      .run(title, authorId, summary ?? null);
    const bookId = Number(info.lastInsertRowid);

    const insertGenre = db.prepare(
      'INSERT INTO book_genres (book_id, genre_id) VALUES (?, ?)'
    );
    for (const genreId of genreIds) insertGenre.run(bookId, genreId);

    const insertInstance = db.prepare('INSERT INTO book_instances (book_id) VALUES (?)');
    for (let i = 0; i < copies; i += 1) insertInstance.run(bookId);

    return getBookDetail(bookId);
  });

  res.status(201).json(createBook());
});

// PATCH /books/:id：支持局部更新，传了 genreIds 就整体替换分类
router.patch('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id, '图书 id');
  findBookOrThrow(id);
  const body = requireObjectBody(req.body);

  const existing = db
    .prepare('SELECT id, title, author_id, summary FROM books WHERE id = ?')
    .get(id);

  const next = {
    title: existing.title,
    authorId: existing.author_id,
    summary: existing.summary,
  };
  let nextGenreIds;

  if (body.title !== undefined) {
    next.title = requireText(body.title, 'title', { maxLength: 200 });
  }
  if (body.authorId !== undefined) {
    next.authorId = requireInt(body.authorId, 'authorId', { min: 1 });
  }
  if (body.summary !== undefined) {
    next.summary = optionalText(body.summary, 'summary', {
      maxLength: 2000,
      allowNull: true,
    });
  }
  if (body.genreIds !== undefined) {
    nextGenreIds = optionalIdArray(body.genreIds, 'genreIds');
  }

  const hasChanges =
    body.title !== undefined ||
    body.authorId !== undefined ||
    body.summary !== undefined ||
    body.genreIds !== undefined;
  if (!hasChanges) {
    throw httpError(400, '没有可更新的字段（title、authorId、summary、genreIds）');
  }

  const updateBook = db.transaction(() => {
    if (body.authorId !== undefined) assertAuthorExists(next.authorId);
    if (nextGenreIds !== undefined) assertGenresExist(nextGenreIds);

    db.prepare('UPDATE books SET title = ?, author_id = ?, summary = ? WHERE id = ?').run(
      next.title,
      next.authorId,
      next.summary,
      id
    );

    if (nextGenreIds !== undefined) {
      db.prepare('DELETE FROM book_genres WHERE book_id = ?').run(id);
      const insertGenre = db.prepare(
        'INSERT INTO book_genres (book_id, genre_id) VALUES (?, ?)'
      );
      for (const genreId of nextGenreIds) insertGenre.run(id, genreId);
    }

    return getBookDetail(id);
  });

  res.json(updateBook());
});

// DELETE /books/:id：有借阅历史的图书不能删，避免历史记录失去关联
router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id, '图书 id');
  findBookOrThrow(id);

  const { count } = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM loans l
       JOIN book_instances bi ON bi.id = l.book_instance_id
       WHERE bi.book_id = ?`
    )
    .get(id);
  if (count > 0) {
    throw httpError(409, '该图书存在借阅记录，无法删除');
  }

  db.prepare('DELETE FROM books WHERE id = ?').run(id);
  res.json({ ok: true });
});

// POST /books/:id/instances  { count? }：给已有图书增加馆藏副本
router.post('/:id/instances', requireAuth, requireAdmin, (req, res) => {
  const bookId = parseId(req.params.id, '图书 id');
  findBookOrThrow(bookId);

  const body = req.body === undefined ? {} : requireObjectBody(req.body);
  const count = optionalInt(body.count, 'count', { min: 1, max: 50 }) ?? 1;

  const addInstances = db.transaction(() => {
    const insert = db.prepare('INSERT INTO book_instances (book_id) VALUES (?)');
    const created = [];
    for (let i = 0; i < count; i += 1) {
      const info = insert.run(bookId);
      created.push(
        db
          .prepare('SELECT id, status FROM book_instances WHERE id = ?')
          .get(Number(info.lastInsertRowid))
      );
    }
    return created;
  });

  res.status(201).json({ data: addInstances() });
});

export default router;
