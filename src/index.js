import { createApp } from './app.js';
import { USING_DEFAULT_JWT_SECRET } from './auth.js';

const PORT = Number(process.env.PORT) || 3000;
const app = createApp();

if (USING_DEFAULT_JWT_SECRET) {
  console.warn('提示：未设置 JWT_SECRET，正在使用开发默认密钥（生产环境请通过环境变量设置）');
}

app.listen(PORT, () => {
  console.log(`图书馆 API 已启动: http://localhost:${PORT}`);
  console.log(`试试: curl http://localhost:${PORT}/books`);
});
