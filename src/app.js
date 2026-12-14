import express from 'express';
import { errorHandler, notFound } from './errors.js';
import authRouter from './routes/auth.js';
import authorsRouter from './routes/authors.js';
import booksRouter from './routes/books.js';
import genresRouter from './routes/genres.js';
import instancesRouter from './routes/instances.js';
import loansRouter from './routes/loans.js';
import membersRouter from './routes/members.js';
import statsRouter from './routes/stats.js';

const CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173';

// 本地前端和 API 不同端口，浏览器需要 CORS 响应头才允许跨域读取
function cors(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
}

export function createApp() {
  const app = express();

  app.use(cors);
  app.use(express.json());

  // 健康检查：确认服务活着
  app.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  app.use('/auth', authRouter);
  app.use('/authors', authorsRouter);
  app.use('/genres', genresRouter);
  app.use('/books', booksRouter);
  app.use('/book-instances', instancesRouter);
  app.use('/members', membersRouter);
  app.use('/loans', loansRouter);
  app.use('/stats', statsRouter);

  // 404 和统一错误处理必须放在所有路由之后
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
