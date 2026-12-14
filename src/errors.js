// 统一错误处理：路由里只管抛错，这里决定 HTTP 状态码和响应格式

// 带 HTTP 状态码的错误，方便在业务代码里随时抛出
export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// 所有未匹配到的路由都走这里，保证接口只返回 JSON
export function notFound(req, res) {
  res.status(404).json({ error: '接口不存在' });
}

// Express 的错误处理中间件必须写满 4 个参数，缺一个都不会被识别
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  // express.json() 解析失败（例如请求体少了个引号）
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: '请求体不是合法的 JSON' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: '请求体过大' });
  }

  // 我们自己用 httpError 抛出来的错误
  if (Number.isInteger(err.status)) {
    return res.status(err.status).json({ error: err.message });
  }

  // 数据库约束是最后防线：即使路由漏了预检查，也能给出合理状态码
  if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({ error: '数据已存在，违反唯一约束' });
  }
  if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return res.status(409).json({ error: '存在关联数据，无法完成操作' });
  }
  if (err.code === 'SQLITE_CONSTRAINT_CHECK') {
    return res.status(400).json({ error: '数据不符合约束条件' });
  }

  // 没预料到的错误：详细堆栈只打到服务端日志，客户端只看到通用文案
  console.error(err);
  res.status(500).json({ error: '服务器内部错误' });
}
