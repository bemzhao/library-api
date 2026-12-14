# CLAUDE.md

只保留每个会话都必须知道的事实。细节按需阅读：

- 项目说明、技术栈、数据模型、接口、路线图 → `README.md`
- 分里程碑的详细计划 → `.claude/plan/`
- 已完成：`001-m1-foundation.md`、`002-m2-loans.md`、`003-m3-admin-crud.md`、`004-m4-search-stats.md`、`005-m5-auth.md`、`006-m6-frontend.md`
- 前端独立仓库：`../library-web`（Vite + React + TypeScript，已完成 M6）
- 下一步：M7 工程化（日志、测试、迁移 PostgreSQL、Docker 部署）

## 关键事实

- Library API：本地图书馆后端，用于学习 Node.js + 关系型数据库
- Node.js 24（≥ 24.22.1）+ pnpm 12.29.0 + Express 5 + SQLite（better-sqlite3），原生 SQL，暂不用 ORM
- 包管理器用 pnpm（`packageManager` 锁定 12.29.0；`pnpm-workspace.yaml` 允许 `better-sqlite3` 构建脚本）
- 本地端口 3000（可用 `PORT` 覆盖）；数据文件 `data/library.db`，不入库
- 已实现游客/会员/管理员权限：JWT HS256（`JWT_SECRET`，7 天）+ scrypt 密码哈希；演示账号见 README
- 代码按资源拆分在 `src/routes/`，入口 `src/index.js` 只负责监听，`src/app.js` 组装路由
- CORS 默认允许 `http://localhost:5173`（`CORS_ORIGIN` 可覆盖），供 `../library-web` 本地联调

## 命令

- `pnpm dev` — 启动（`node --watch`）
- `pnpm db:reset` — 删库重建 + 初始数据（会清空数据；改过表结构后必须执行）
- `pnpm start` — 启动（不监听改动）

## 约定

- 每个可运行的小功能提交一次；改表结构同步 `sql/schema.sql` 与 README
- 接口只返回 JSON；前端以后独立仓库
- 所有失败响应统一 `{ error: "..." }`；列表统一 `{ data, pagination }`
- 开始工作前先读当前计划文件；计划变化时更新对应文件

## 协作方式

用户是前端出身、正在学后端：用大白话解释，不要求读官方文档；直接给可运行代码和唯一下一步；小步走、每步可验证；报错先带用户读堆栈。
