/**
 * 包边界契约测试（packages.md §6 的 T11 在阶段 0 的最小可测子集）。
 * 这里测的是「结构」：exports 形状、发布字段、ESM、进程 API 禁入。
 * 依赖方向本身由 pnpm deps:check（dependency-cruiser）负责，两者互补。
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');

/** packages.md §1 的 13 个包，顺序与表一致。 */
const PACKAGE_NAMES = [
  'core-schema',
  'project-io',
  'media',
  'git-service',
  'validation',
  'compose',
  'site-runtime',
  'templates',
  'ui-tokens',
  'ui-kit',
  'checks',
  'skill-cli',
  'i18n',
] as const;

const APPS = ['studio', 'site-runtime'] as const;

/** packages.md §4：出口只允许已登记子路径；适配器与资源例外在 §5.5 / §5.6 记账。 */
const ALLOWED_EXPORTS = new Map<string, ReadonlySet<string>>(
  PACKAGE_NAMES.map((name) => {
    const keys = new Set(['.', './package.json']);
    if (name === 'templates') {
      keys.add('./block-adapter');
      keys.add('./block-review');
      keys.add('./block-render');
      // W16 S7 P5 派生层（ADR-0080 / D-230；packages.md §5.5 增补记）。
      keys.add('./block-derivation');
    }
    if (name === 'ui-tokens') {
      keys.add('./tokens.css');
    }
    return [name, keys] as const;
  }),
);

interface PackageJson {
  name?: string;
  version?: string;
  type?: string;
  private?: boolean;
  exports?: Record<string, unknown>;
  files?: string[];
  sideEffects?: boolean | string[];
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: Record<string, string>;
  packageManager?: string;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, 'utf8')) as T;
}

const packageJsonPath = (name: string): string =>
  path.join(repoRoot, 'packages', name, 'package.json');

describe('13 个包的 exports 白名单', () => {
  it.each(PACKAGE_NAMES)('%s 的 exports 只有白名单内的入口', async (name) => {
    const pkg = await readJson<PackageJson>(packageJsonPath(name));
    const exportsField = pkg.exports ?? {};
    const actual = Object.keys(exportsField);
    const allowed = ALLOWED_EXPORTS.get(name) ?? new Set<string>();

    expect(actual.filter((key) => !allowed.has(key))).toEqual([]);
    expect(actual.some((key) => key.includes('*'))).toBe(false);
    expect(actual).toContain('.');
  });

  it('没有任何包用通配符出口（"./*" 会让公共面失控）', async () => {
    const offenders: string[] = [];
    for (const name of PACKAGE_NAMES) {
      const pkg = await readJson<PackageJson>(packageJsonPath(name));
      for (const key of Object.keys(pkg.exports ?? {})) {
        if (key.includes('*')) {
          offenders.push(`${name}:${key}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('. 的出口都指向 dist，且 files 含 dist、sideEffects 为 false（ui-* 是 css 例外）', async () => {
    for (const name of PACKAGE_NAMES) {
      const pkg = await readJson<PackageJson>(packageJsonPath(name));
      const entry = pkg.exports?.['.'] as Record<string, string> | undefined;

      expect(entry, `${name} 缺少 "." 出口`).toBeDefined();
      expect(entry?.types).toBe('./dist/index.d.ts');
      expect(entry?.import).toBe('./dist/index.js');
      expect(pkg.files).toContain('dist');

      const isUi = name === 'ui-tokens' || name === 'ui-kit';
      expect(pkg.sideEffects).toEqual(isUi ? ['**/*.css'] : false);
    }
  });

  it('13 个包全是纯 ESM，且包名按 @psb/ 收口', async () => {
    for (const name of PACKAGE_NAMES) {
      const pkg = await readJson<PackageJson>(packageJsonPath(name));
      expect(pkg.name, `${name} 的包名`).toBe(`@psb/${name}`);
      expect(pkg.type, `${name} 必须是 "type": "module"`).toBe('module');
    }
  });

  it('@psb/templates/block-adapter 是独立的 source 与 dist 子路径', async () => {
    const pkg = await readJson<PackageJson>(packageJsonPath('templates'));
    const entry = pkg.exports?.['./block-adapter'] as Record<string, string> | undefined;

    expect(entry).toEqual({
      '@psb/source': './src/adapt-block.ts',
      types: './dist/adapt-block.d.ts',
      import: './dist/adapt-block.js',
    });
  });

  it('@psb/templates/block-review 是独立的 source 与 dist 子路径', async () => {
    const pkg = await readJson<PackageJson>(packageJsonPath('templates'));
    expect(pkg.exports?.['./block-review']).toEqual({
      '@psb/source': './src/block-review.ts',
      types: './dist/block-review.d.ts',
      import: './dist/block-review.js',
    });
  });
});

describe('两个宿主', () => {
  it.each(APPS)('apps/%s 私有、纯 ESM、不被发布', async (dir) => {
    const pkg = await readJson<PackageJson>(path.join(repoRoot, 'apps', dir, 'package.json'));
    expect(pkg.private).toBe(true);
    expect(pkg.type).toBe('module');
    expect(pkg.name?.startsWith('@psb/')).toBe(true);
  });
});

describe('F4：core-schema 零运行时依赖（除 zod，D-209）', () => {
  it('dependencies 只允许 zod（唯一例外，ADR-0063）', async () => {
    const pkg = await readJson<PackageJson>(packageJsonPath('core-schema'));
    const deps = Object.keys(pkg.dependencies ?? {});
    expect(deps.filter((dep) => dep !== 'zod')).toEqual([]);
  });
});

describe('G5：进程 API 只许出现在 apps/* 与 skill-cli', () => {
  const FORBIDDEN = /process\.(argv|exit|stdout)/;

  async function collectSources(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
      .map((entry) => path.join(entry.parentPath, entry.name));
  }

  it('其他 12 个包的 src 里没有 process.argv / process.exit / process.stdout', async () => {
    const offenders: string[] = [];
    for (const name of PACKAGE_NAMES) {
      if (name === 'skill-cli') {
        continue;
      }
      const dir = path.join(repoRoot, 'packages', name, 'src');
      for (const file of await collectSources(dir)) {
        const text = await readFile(file, 'utf8');
        if (FORBIDDEN.test(text)) {
          offenders.push(path.relative(repoRoot, file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
