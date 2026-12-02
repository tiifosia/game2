// 서버 시작점: npm run dev (개발) / npm start (실행)
// 두 모드 모두 포트 하나(기본 3000)에서 화면과 게임 서버를 함께 연다.

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createGameServer } from './app';
import { printBanner } from './lan';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isProd = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';

const { app, httpServer } = createGameServer();

if (isProd) {
  const dist = join(root, 'dist');
  if (!existsSync(join(dist, 'index.html'))) {
    console.error('dist 폴더가 없어요. 먼저 npm run build 를 실행하거나 npm start 로 시작해 주세요.');
    process.exit(1);
  }
  // 파일 이름에 해시가 붙은 파일은 오래 캐시, index.html은 매번 새로
  app.use(
    '/assets',
    express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }),
  );
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(dist, 'index.html'));
  });
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: join(root, 'vite.config.ts'),
    server: { middlewareMode: true, hmr: { server: httpServer } },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

httpServer.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  포트 ${port}을(를) 이미 다른 프로그램이 쓰고 있어요.`);
    console.error(`  이미 켜 둔 서버 터미널을 닫거나, PORT=3001 npm run dev 처럼 다른 포트로 실행해 주세요.\n`);
    process.exit(1);
  }
  throw err;
});

httpServer.listen(port, host, () => {
  void printBanner(port, isProd ? 'prod' : 'dev');
});
