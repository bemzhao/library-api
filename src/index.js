import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 3000;
const app = createApp();

app.listen(PORT, () => {
  console.log(`图书馆 API 已启动: http://localhost:${PORT}`);
  console.log(`试试: curl http://localhost:${PORT}/books`);
});
