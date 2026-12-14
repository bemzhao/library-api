# 004 — M4 搜索与统计

状态：已完成（2026-12-14）
对应路线图：M4 搜索与统计

## 目标

让图书列表能按关键字/分类/作者/是否有可借副本筛选，补上热门排行和总览统计，并补上对应索引。

## 要做的接口

### 1. 图书搜索 `GET /books`

在原有分页上增加查询参数：

- `q`：关键字，模糊匹配书名、作者名、分类名（最长 100 字，`%`、`_` 会被转义为普通字符）
- `genreId`：按分类筛选
- `authorId`：按作者筛选
- `available=true|false`：是否有 `available` 状态的副本

多个条件用 `AND` 组合。所有值仍走 SQL 占位符。

### 2. 热门排行 `GET /stats/popular?limit=10`

按历史借阅次数倒序返回图书（`limit` 1–50，默认 10）：

```json
{ "data": [{ "bookId": 1, "title": "三体", "author": "刘慈欣", "borrowCount": 3 }] }
```

### 3. 总览统计 `GET /stats/overview`

返回图书数、副本数（按状态拆分）、会员数、借阅数（进行中 / 已逾期 / 历史总数）。

### 4. 借阅历史

- 已有 `GET /loans?memberId=&status=&page=&pageSize=`（M5 起按权限过滤）
- 新增 `GET /members/:id/loans`：某个会员的借阅列表，支持 `status` 和分页（本人或管理员可看）

## 索引

在 `sql/schema.sql` 补充：

```sql
CREATE INDEX idx_book_genres_genre ON book_genres(genre_id);
CREATE INDEX idx_book_instances_book ON book_instances(book_id);
CREATE INDEX idx_loans_instance ON loans(book_instance_id);
CREATE INDEX idx_loans_borrowed ON loans(borrowed_at);
```

说明：`LIKE '%关键字%'` 前后都有通配符，普通 B-Tree 索引帮不上忙；当前数据量下全表扫描足够快，等数据变大再考虑 FTS5 全文索引。

## 验收

- [x] `q` 能搜到书名、作者、分类名
- [x] `q` 中的 `%`、`_` 按普通字符处理
- [x] `genreId`、`authorId`、`available` 筛选正确，且能与 `q`、分页组合
- [x] 热门排行按借阅次数排序，`limit` 校验生效
- [x] 总览统计数字与数据库一致
- [x] `GET /members/:id/loans` 可用
- [x] `npm run db:reset` 能创建新索引

## 不在本期范围

- 鉴权细节（M5，先让接口可用，再统一加权限）
- 缓存与全文索引
