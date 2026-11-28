import type { RequestListener } from 'node:http';
import { createServer as createHttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type * as Fixture from './block-review-build.js';

export async function blockBrowserFixture(
  name: string,
  mode: Fixture.BrowserBuildMode = 'synthetic',
) {
  const requireStudio = createRequire(join(process.cwd(), 'apps/studio/package.json'));
  const { createServer } = (await import(pathToFileURL(requireStudio.resolve('vite')).href)) as {
    createServer: (
      options: unknown,
    ) => Promise<{ ssrLoadModule: (path: string) => Promise<unknown>; close: () => Promise<void> }>;
  };
  const vite = await createServer({
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    resolve: { conditions: ['@psb/source', 'node', 'import'] },
    ssr: { resolve: { conditions: ['@psb/source', 'node'] } },
  });
  const entry = (await vite.ssrLoadModule(
    '/tests/support/block-review-build.ts',
  )) as typeof Fixture;
  const { root, directory } = await entry.prepareBrowserBuild(name, mode);
  await vite.close();
  const mime: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.json': 'application/json',
  };
  const serve: RequestListener = (req, res) => {
    void (async () => {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname).replace(
        /^\/photos\//,
        '',
      );
      const candidates =
        path.startsWith('zh-CN/') || path.startsWith('en/')
          ? [path]
          : ['zh-CN/' + path, 'en/' + path];
      for (const candidate of candidates) {
        const base = resolve(directory);
        const target = resolve(
          base,
          candidate.endsWith('/') ? candidate + 'index.html' : candidate,
        );
        if (!target.startsWith(base + sep)) break;
        try {
          const bytes = await readFile(target);
          res
            .writeHead(200, { 'content-type': mime[extname(target)] ?? 'application/octet-stream' })
            .end(bytes);
          return;
        } catch {
          continue;
        }
      }
      res.writeHead(404).end('not found');
    })().catch(() => {
      res.writeHead(500).end();
    });
  };
  const server = createHttpServer(serve);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('server failed');
  return {
    root,
    directory,
    entry,
    origin: 'http://127.0.0.1:' + address.port,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((done, reject) =>
        server.close((error) => (error ? reject(error) : done())),
      );
    },
  };
}
