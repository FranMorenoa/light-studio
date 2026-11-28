/**
 * 本地示例站构建驱动（ADR-0080 / D-231）。
 *
 * 经 Vite SSR 加载 `examples/local-photo-site/build-entry.ts`（内核包按 `@psb/source`
 * 条件解析 TS 源码），完成派生图（`assets/public/`）与正式构建（`dist/<locale>/`）。
 *
 * 用法：
 *   node scripts/build-local-photo-example.mjs --example-root <目录>
 *
 * 退出码：0 成功；2 参数缺失；3 构建失败。
 */
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const exampleRoot = argValue('--example-root') ?? join(REPO_ROOT, 'examples', 'local-photo-site');
const projectRoot = join(exampleRoot, 'site-project');
if (!existsSync(join(projectRoot, 'project.json'))) {
  process.stderr.write(
    `示例项目缺失：先运行 scripts/prepare-local-photo-example.mjs（期望 ${projectRoot}）\n`,
  );
  process.exit(2);
}

// vite 只在 apps/studio 的依赖里声明（pnpm 不提升到仓库根），从这里解析它的 ESM 入口。
const resolveFromStudio = createRequire(join(REPO_ROOT, 'apps', 'studio', 'package.json'));
const { createServer } = await import(pathToFileURL(resolveFromStudio.resolve('vite')).href);

const vite = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  resolve: { conditions: ['@psb/source', 'node', 'import'] },
  ssr: { resolve: { conditions: ['@psb/source', 'node'] } },
});
try {
  const entry = await vite.ssrLoadModule('/examples/local-photo-site/build-entry.ts');
  const derived = await entry.deriveOriginals(projectRoot);
  const summary = await entry.buildSite(REPO_ROOT, projectRoot);
  process.stdout.write(`派生原图 ${String(derived)} 张；构建完成：${summary}\n`);
} catch (error) {
  process.stderr.write(`构建失败：${error?.message ?? String(error)}\n`);
  process.exit(3);
} finally {
  await vite.close();
}
