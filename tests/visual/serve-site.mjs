/**
 * 公开站产物的静态伺服（B2 S0）——`dist/<locale>/` 只读文件服务，供 Playwright 截图。
 *
 * 为什么不用 studio 的 `/api/preview`：那一条要求起整套 Studio 服务（令牌、SSE、
 * `.studio/session.json`），而公开站基线是纯静态产物 + 无登录态（任务书 §5）。
 * 这里用 Node 内置 `node:http`，路径安全判定照抄 `apps/studio/src/server/preview.ts`
 * 的 `resolvePreviewPath`（locale 段 + 逐段拒绝 `..` / 反斜杠 / 盘符 / 点开头）。
 *
 * 用法：`node serve-site.mjs --root <dist 目录> --port 4323`。
 * 就绪信号是进程打印 `serving:` 一行，Playwright 侧以 `url` 探活为准。
 */
import { createServer } from 'node:http';
import { stat, readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

/** 取 `--name value` 形式的参数（同 `apps/studio/scripts/serve.mjs`）。 */
function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const baseDir = process.env.INIT_CWD ?? process.cwd();
const root = resolve(baseDir, argValue('--root') ?? 'tests/.tmp/visual-site/dist');
const rawPort = argValue('--port');
const port = rawPort === undefined ? 4323 : Number(rawPort);
if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
  process.stderr.write(`无效端口：${String(rawPort)}\n`);
  process.exit(2);
}

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** 路径段只允许安全字符；试图逃出 root 一律 404，绝不猜测。 */
function resolveWithin(segments) {
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      segment.includes('\\') ||
      segment.includes(':') ||
      segment.startsWith('.')
    ) {
      return null;
    }
  }
  const base = resolve(root);
  const target = resolve(join(base, ...segments));
  if (target !== base && !target.startsWith(base + sep)) {
    return null;
  }
  return target;
}

const server = createServer(async (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('bad request');
    return;
  }
  const segments = pathname.split('/').filter((segment) => segment !== '');
  const target = resolveWithin(segments);
  if (target === null) {
    res.writeHead(404).end('not found');
    return;
  }
  let file = target;
  try {
    const info = await stat(file);
    if (info.isDirectory()) {
      file = join(file, 'index.html');
    }
    const bytes = await readFile(file);
    const type = CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, {
      'content-type': type,
      'content-length': bytes.length,
      'cache-control': 'no-store',
    });
    res.end(bytes);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
});

server.on('error', (error) => {
  // 端口被占是这台机器的现实状态（并行会话共用一批本地服务）：报清端口与处置建议，
  // 不吐裸栈。Playwright 侧 `reuseExistingServer: false` 就是要撞上时失败，不误连。
  if (error && typeof error === 'object' && 'code' in error && error.code === 'EADDRINUSE') {
    process.stderr.write(
      `serve-site: 端口 ${String(port)} 已被占用（上次运行的残留进程或并行会话）。` +
        `先确认 127.0.0.1:${String(port)} 的监听者，再重跑。\n`,
    );
    process.exit(3);
  }
  process.stderr.write(`serve-site: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(4);
});

server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`serving: ${root} at http://127.0.0.1:${String(port)}/\n`);
});
