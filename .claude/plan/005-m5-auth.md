# 005 — M5 登录鉴权

状态：已完成（2026-12-14）
对应路线图：M5 登录鉴权

## 目标

让会员能注册/登录拿到 JWT，并按「游客 / 会员 / 管理员」控制每个接口的访问权限。

## 数据库变化

`members` 表新增两列（当前阶段仍用 `npm run db:reset` 重建）：

- `password_hash TEXT NOT NULL`：`scrypt` 加盐哈希，格式 `scrypt$盐$哈希`
- `role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin'))`

初始账号（写入 `seed.sql`）：

| 邮箱 | 密码 | 角色 |
|---|---|---|
| `admin@example.com` | `admin123` | admin |
| `zhangsan@example.com` | `member123` | member |
| `lisi@example.com` | `member123` | member |

## 密码与令牌

- 密码哈希用 Node 内置 `crypto.scryptSync` + 随机盐，比较用 `timingSafeEqual`，不引入额外依赖
- JWT 使用标准 HS256：`header.payload.signature`，密钥读 `process.env.JWT_SECRET`（未设置时用开发默认值并打印提示）
- payload：`{ sub: 用户 id 字符串, role, iat, exp }`，有效期 7 天
- 不把 `password_hash` 返回给客户端

## 接口

- `POST /auth/register`：`{ name, email, password }` → `201 { token, user }`，角色固定 `member`
- `POST /auth/login`：`{ email, password }` → `200 { token, user }`；错误统一返回 `401 邮箱或密码错误`
- `GET /auth/me`：需要登录 → `{ user }`

## 权限矩阵

| 接口 | 游客 | 会员 | 管理员 |
|---|---|---|---|
| `GET /health`、`GET /books*`、`GET /authors*`、`GET /genres*` | ✅ | ✅ | ✅ |
| `GET /stats/*` | ✅ | ✅ | ✅ |
| `POST /auth/register`、`POST /auth/login` | ✅ | ✅ | ✅ |
| `GET /auth/me` | ❌ | ✅ | ✅ |
| `POST /loans` | ❌ | 只能给自己借 | 可给任意会员借 |
| `POST /loans/:id/return` | ❌ | 只能还自己的 | 可还任意 |
| `GET /loans` | ❌ | 只能看自己的 | 看全部，可按会员筛选 |
| `GET /members/:id/loans` | ❌ | 只能看自己的 | 任意会员 |
| 作者/分类/图书/副本/会员的写接口 | ❌ | ❌ | ✅ |
| `GET /members*` | ❌ | ❌ | ✅ |

> 图书、作者、分类的读接口保持公开，方便前端无需登录就能浏览。

## 实现方式

- `src/auth.js`：密码哈希、签发/校验 JWT、`requireAuth`、`requireAdmin`
- `src/routes/auth.js`：注册、登录、当前用户
- 其他路由在需要的地方挂 `requireAuth` / `requireAdmin`，数据归属检查（只能操作自己的借阅）直接写在路由里

## 验收

- [x] 注册成功返回 token 和 user，不包含密码哈希
- [x] 重复邮箱注册 `409`
- [x] 登录成功返回 token；密码错误或邮箱不存在统一 `401`
- [x] 无 token / 伪造 token / 过期 token 访问受保护接口返回 `401`
- [x] 普通会员访问管理接口 `403`
- [x] 会员只能借自己的、还自己的、看自己的借阅；越权返回 `403`
- [x] 管理员可管理全部资源并给任意会员借书
- [x] 原有借阅事务、唯一索引和错误码仍正确

## 不在本期范围

- refresh token、登出黑名单、找回密码
- 更细粒度的权限（如馆员角色）
