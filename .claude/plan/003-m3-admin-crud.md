# 003 — M3 管理接口

状态：已完成（2026-12-14）
对应路线图：M3 管理接口

## 目标

把散落在 `src/index.js` 里的路由拆开，补上作者、分类、图书、馆藏副本、会员的增删改查，并统一参数校验与错误响应格式。

## 结构

```
src/
├── app.js          # 组装中间件与路由（不监听端口，方便以后测试）
├── index.js        # 启动 HTTP 服务
├── errors.js       # httpError + 统一错误处理 + 404
├── validation.js   # 参数校验小工具
├── pagination.js   # 分页解析与响应元信息
└── routes/
    ├── authors.js
    ├── genres.js
    ├── books.js
    ├── instances.js
    ├── members.js
    └── loans.js
```

## 统一约定

- 成功：返回 JSON 对象；列表统一 `{ data, pagination }`，单条直接返回对象，删除返回 `{ ok: true }`
- 失败：统一 `{ error: "中文提示" }`
  - 参数不合法 `400`
  - 未登录 `401`，无权限 `403`（M5 启用）
  - 资源不存在 `404`
  - 冲突（重复、已借出、有关联数据）`409`
  - 未知异常 `500`（只返回通用文案，具体堆栈打到服务端日志）
- 请求体不是合法 JSON：`400`
- 未知路由：`404`

## 要做的接口

### 作者 `/authors`
- `GET /authors?page=&pageSize=`：分页列表
- `GET /authors/:id`
- `POST /authors`：`{ name }`
- `PATCH /authors/:id`：`{ name }`
- `DELETE /authors/:id`：名下还有图书时 `409`

### 分类 `/genres`
- `GET /genres`、`GET /genres/:id`
- `POST /genres`：`{ name }`，名称唯一
- `PATCH /genres/:id`、`DELETE /genres/:id`（自动解除与图书的关联）

### 图书 `/books` 与副本 `/book-instances`
- `GET /books?page=&pageSize=`（M4 再扩展搜索条件）
- `GET /books/:id`：含作者、分类数组、副本数组
- `POST /books`：`{ title, authorId, summary?, genreIds?, copies? }`；`copies` 默认 1，事务内同时建图书、分类关联、副本
- `PATCH /books/:id`：可改 `title`、`authorId`、`summary`、`genreIds`
- `DELETE /books/:id`：有借阅历史的图书不能删 `409`
- `POST /books/:id/instances`：`{ count? }` 新增副本，默认 1
- `PATCH /book-instances/:id`：`{ status }`，只允许在 `available` / `lost` 间调整；有未归还借阅时 `409`
- `DELETE /book-instances/:id`：有借阅记录时 `409`

### 会员 `/members`
- `GET /members`、`GET /members/:id`（M5 起仅管理员）
- `POST /members`：`{ name, email, password?, role? }`（M5 起密码必填，注册见 `/auth/register`）
- `PATCH /members/:id`
- `DELETE /members/:id`：有借阅记录或删除自己时 `409`

## 验收

- [x] 各资源 CRUD 正常
- [x] 重复邮箱、重复分类名返回 `409`
- [x] 引用不存在的作者/分类返回 `400`
- [x] 缺少字段、类型错误、非法 id 返回 `400`
- [x] 非法 JSON 返回 `400` 而不是 `500`
- [x] 未知路由返回 JSON 格式 `404`
- [x] 原有 `/health`、`/books`、`/loans` 行为保持兼容

## 不在本期范围

- 搜索、统计（M4）
- 登录鉴权与权限控制（M5）
