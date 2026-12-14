-- 初始数据：让你一启动就能查到东西

INSERT INTO authors (name) VALUES
  ('刘慈欣'), ('余华'), ('村上春树');

INSERT INTO genres (name) VALUES
  ('科幻'), ('文学'), ('小说');

INSERT INTO books (title, author_id, summary) VALUES
  ('三体', 1, '地球文明与三体文明的第一次接触。'),
  ('活着', 2, '福贵的一生。'),
  ('挪威的森林', 3, '渡边与两个女孩的青春故事。');

INSERT INTO book_genres (book_id, genre_id) VALUES
  (1, 1),          -- 三体 → 科幻
  (2, 2),          -- 活着 → 文学
  (3, 2), (3, 3);  -- 挪威的森林 → 文学、小说

INSERT INTO book_instances (book_id) VALUES
  (1), (1),  -- 三体 2 本
  (2), (2),  -- 活着 2 本
  (3);       -- 挪威的森林 1 本

-- 演示账号（密码用 scrypt 加盐哈希存储）：
-- 管理员 admin@example.com / admin123
-- 会员   zhangsan@example.com / member123
-- 会员   lisi@example.com / member123
INSERT INTO members (name, email, password_hash, role) VALUES
  ('张三', 'zhangsan@example.com',
   'scrypt$7af0cc5ced1376e257d7f56b55a5a0da$115bd0c973942a5a8247149c6bbbdfb77fb9cef0a428247e718687af17ff5f8d3704994f6d6d20de7e20c242c935840817bb0ebbd6ae5af9410f292a5fa8cda1',
   'member'),
  ('李四', 'lisi@example.com',
   'scrypt$7af0cc5ced1376e257d7f56b55a5a0da$115bd0c973942a5a8247149c6bbbdfb77fb9cef0a428247e718687af17ff5f8d3704994f6d6d20de7e20c242c935840817bb0ebbd6ae5af9410f292a5fa8cda1',
   'member'),
  ('管理员', 'admin@example.com',
   'scrypt$1fee7f163fc4d94fd4f1ecf28839d8a1$4e3a1ba913b63b4b50e7b3507482f71c344e68424e55f5e50df25b5bf37f2198f798c99d4acc69faee128009bac6b8f28f18b8da2f134cf8cfd5d0af17369df0',
   'admin');

-- 张三借了《三体》第 1 本，30 天后到期
INSERT INTO loans (book_instance_id, member_id, due_at)
VALUES (1, 1, datetime('now', '+30 days'));

-- 副本状态要和借阅记录保持一致：借出中的副本不能是 available
UPDATE book_instances SET status = 'borrowed' WHERE id = 1;
