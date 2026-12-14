# Library API

一个本地图书馆的后端服务，用来系统学习 Node.js 与关系型数据库。项目按小步迭代，每完成一个可运行的功能就提交一次。

## 技术栈

| 层 | 选择 | 说明 |
|---|---|---|
| 运行时 | Node.js 24（≥ 24.22.1） | 根目录 `.nvmrc` 固定为 `24.22.1` |
| 包管理 | pnpm 12.29.0 | `packageManager` 字段锁定版本，可用 `corepack enable pnpm` 启用 |
| Web 框架 | Express 5 | |
| 数据库 | SQLite（better-sqlite3） | 本地零依赖、便于起步；后续迁移 PostgreSQL |
| 数据访问 | 原生 SQL | 先理解 SQL，再考虑引入 ORM |
| 鉴权 | JWT（HS256，Node 内置 crypto） | 密码用 scrypt 加盐哈希，不引入额外依赖 |

## 快速开始

环境要求：Node.js ≥ 24.22.1、pnpm 12.29.0（用 nvm 的话，项目根目录已提供 `.nvmrc`，执行 `nvm use` 即可；pnpm 可用 `corepack enable pnpm` 启用，`package.json` 的 `packageManager` 已锁定版本）。

```bash
pnpm install
pnpm db:reset   # 重建数据库并写入初始数据（会清空现有数据）
pnpm dev        # http://localhost:3000
```

`pnpm-workspace.yaml` 中已允许原生依赖 `better-sqlite3` 执行安装/构建脚本。

可选环境变量：

- `PORT`：监听端口，默认 `3000`
- `JWT_SECRET`：JWT 签名密钥；不设置时会使用开发默认值并打印警告，生产环境务必设置
- `CORS_ORIGIN`：允许跨域访问的前端地址，默认 `http://localhost:5173`（对应 `../library-web`）

### 演示账号

`pnpm db:reset` 会写入以下账号（密码只保存 scrypt 哈希）：

| 邮箱 | 密码 | 角色 |
|---|---|---|
| `admin@example.com` | `admin123` | admin（管理员） |
| `zhangsan@example.com` | `member123` | member（普通会员） |
| `lisi@example.com` | `member123` | member（普通会员） |

### 快速验证

```bash
curl http://localhost:3000/health
curl http://localhost:3000/books
curl "http://localhost:3000/books?q=三体&available=true"
curl http://localhost:3000/stats/overview

# 登录拿 token
curl -s -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"zhangsan@example.com","password":"member123"}'

# 把返回的 token 填进来，访问需要登录的接口
curl http://localhost:3000/auth/me -H 'Authorization: Bearer <token>'
curl http://localhost:3000/loans -H 'Authorization: Bearer <token>'

# 管理员账号可以调用管理接口
curl -X POST http://localhost:3000/authors \
  -H 'Authorization: Bearer <管理员token>' \
  -H 'Content-Type: application/json' \
  -d '{"name":"新作者"}'
```

## 目录结构

```
.
├── src/                  # 服务代码
│   ├── index.js          # 启动 HTTP 服务
│   ├── app.js            # 组装中间件与路由（导出 createApp）
│   ├── db.js             # 数据库连接
│   ├── errors.js         # httpError、统一错误处理、404
│   ├── validation.js     # 参数校验小工具
│   ├── pagination.js     # 分页解析与响应元信息
│   ├── auth.js           # 密码哈希、JWT 签发/校验、鉴权中间件
│   ├── loan-query.js     # 借阅列表 SQL（/loans 与 /members/:id/loans 共用）
│   └── routes/           # 按资源拆分的路由
│       ├── auth.js
│       ├── authors.js
│       ├── genres.js
│       ├── books.js
│       ├── instances.js
│       ├── members.js
│       ├── loans.js
│       └── stats.js
├── scripts/              # 工具脚本（建库等）
├── sql/                  # 表结构与初始数据
├── data/                 # SQLite 数据文件（已加入 .gitignore）
├── .claude/plan/         # 分里程碑的详细计划
└── README.md
```

## 数据模型

| 表 | 作用 |
|---|---|
| `authors` | 作者 |
| `genres` | 分类，名称唯一 |
| `books` | 图书，属于一个作者 |
| `book_genres` | 图书 ↔ 分类（多对多） |
| `book_instances` | 馆藏副本，`status` 为 `available` / `borrowed` / `lost` |
| `members` | 会员，含 `password_hash`（scrypt 哈希）和 `role`（`member` / `admin`） |
| `loans` | 借阅记录，`returned_at` 为空表示未归还 |

关键约束与索引：

- 部分唯一索引 `one_active_loan_per_instance` 保证同一副本同时最多只有一条未归还记录
- 常用查询索引：图书作者、借阅会员、未归还到期时间、分类关联、副本所属图书、借阅副本、借阅时间
- `pnpm db:reset` 会重建全部表和索引

## 接口约定

- 所有接口只返回 JSON
- 成功：
  - 列表：`{ "data": [...], "pagination": { "page": 1, "pageSize": 10, "total": 3, "totalPages": 1 } }`
  - 单条：直接返回对象
  - 删除：`{ "ok": true }`
- 失败：`{ "error": "中文提示" }`
  - `400` 参数不合法 / 请求体不是合法 JSON
  - `401` 未登录或 token 无效/过期
  - `403` 已登录但权限不够
  - `404` 资源或接口不存在
  - `409` 冲突（重复、已借出/已归还、存在关联数据等）
  - `500` 服务器内部错误（堆栈只打到服务端日志）
- 需要登录的接口带请求头：`Authorization: Bearer <token>`

## 接口列表

### 公开接口（不需要登录）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查 |
| GET | `/books` | 图书列表，支持 `q`、`genreId`、`authorId`、`available`、`page`、`pageSize` |
| GET | `/books/:id` | 图书详情（含作者、分类数组、副本数组） |
| GET | `/authors`、`/authors/:id` | 作者列表/详情 |
| GET | `/genres`、`/genres/:id` | 分类列表/详情 |
| GET | `/stats/popular?limit=10` | 按历史借阅次数排序的热门图书（`limit` 1–50） |
| GET | `/stats/overview` | 总览统计（图书、副本各状态、会员、借阅数） |
| POST | `/auth/register` | 注册普通会员：`{ name, email, password }` → `{ token, user }` |
| POST | `/auth/login` | 登录：`{ email, password }` → `{ token, user }` |

图书搜索说明：`q` 会对书名、作者名、分类名做模糊匹配（最长 100 字，`%`、`_` 按普通字符处理）；多个条件用 `AND` 组合。

### 需要登录

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/auth/me` | 会员/管理员 | 当前登录用户 |
| POST | `/loans` | 会员/管理员 | 借书：`{ memberId?, bookInstanceId, days? }`；会员只能借给自己（可省略 `memberId`），管理员必须指定 `memberId` |
| POST | `/loans/:id/return` | 会员/管理员 | 还书；会员只能还自己的，管理员可还任意 |
| GET | `/loans` | 会员/管理员 | 借阅列表，支持 `status=active\|overdue\|returned`、`memberId`、分页；会员只能看自己的 |
| GET | `/members/:id/loans` | 本人/管理员 | 某会员的借阅列表，支持 `status`、分页 |

### 管理员接口（`role = admin`）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/members`、`/members/:id` | 会员列表/详情 |
| POST | `/members` | 新建会员：`{ name, email, password, role? }` |
| PATCH | `/members/:id` | 修改会员：`{ name?, email?, role?, password? }` |
| DELETE | `/members/:id` | 删除会员（不能删自己、最后一名管理员、有借阅记录的会员） |
| POST/PATCH/DELETE | `/authors`、`/authors/:id` | 作者增删改：`{ name }`（名下有图书时不能删） |
| POST/PATCH/DELETE | `/genres`、`/genres/:id` | 分类增删改：`{ name }`（删除会解除与图书的关联） |
| POST | `/books` | 新建图书：`{ title, authorId, summary?, genreIds?, copies? }`，`copies` 默认 1 |
| PATCH | `/books/:id` | 修改图书：`{ title?, authorId?, summary?, genreIds? }` |
| DELETE | `/books/:id` | 删除图书（有借阅历史时 `409`） |
| POST | `/books/:id/instances` | 新增副本：`{ count? }`，默认 1 |
| PATCH | `/book-instances/:id` | 调整副本状态：`{ status: "available" \| "lost" }`（有未归还借阅时 `409`） |
| DELETE | `/book-instances/:id` | 删除副本（有借阅记录时 `409`） |

## 鉴权说明

- 密码：`crypto.scryptSync` + 每用户随机盐，存储格式 `scrypt$盐$哈希`，校验用 `timingSafeEqual`
- 令牌：标准 JWT HS256，payload 含 `sub`（用户 id）、`role`、`iat`、`exp`，有效期 7 天
- 接口不返回 `password_hash`；每次鉴权都会重新从数据库查用户，角色以数据库为准
- 当前不包含 refresh token、登出黑名单、找回密码；JWT 是无状态的，登出只需前端丢弃 token

## 路线图

> 每个里程碑的详细计划放在 `.claude/plan/`：001–006（已完成）。

- [x] **M1 地基**：Express + SQLite、7 张表、图书列表接口
- [x] **M2 借阅闭环**：借书 `POST /loans`、还书、逾期查询；事务与并发保护
- [x] **M3 管理接口**：图书、作者、分类、会员的增删改查；参数校验；统一错误处理
- [x] **M4 搜索与统计**：关键字搜索、热门排行、借阅历史；索引与查询优化
- [x] **M5 登录鉴权**：会员登录、JWT、管理员与普通会员权限
- [x] **M6 前端**：Vite + React + TypeScript 最小页面（独立仓库 `../library-web`）
- [ ] **M7 工程化**：日志、测试、迁移到 PostgreSQL、Docker 部署

## 开发约定

- 每完成一个可运行的小功能，提交一次
- 修改表结构时，同步更新 `sql/schema.sql` 和本 README 的数据模型
- 有真实数据之前，用 `pnpm db:reset` 重建数据库；有真实数据之后，再引入迁移文件
