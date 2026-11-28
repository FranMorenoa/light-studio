import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const requireStudio = createRequire(join(process.cwd(), 'apps/studio/package.json'));
const { createServer } = await import(pathToFileURL(requireStudio.resolve('vite')).href);
const vite = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  resolve: { conditions: ['@psb/source', 'node', 'import'] },
  ssr: { resolve: { conditions: ['@psb/source', 'node'] } },
});
try {
  await (await vite.ssrLoadModule('/tests/support/studio-block-fixture.ts')).prepareStudioBlocks();
} finally {
  await vite.close();
}
