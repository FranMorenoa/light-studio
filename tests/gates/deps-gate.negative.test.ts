/**
 * 包边界门禁的负例自测（B10）：证明 pnpm deps:check 真的会失败。
 *
 * 做法：在临时目录里造一个和仓同形的 packages/ apps/ 小样本，故意写违规引用，
 * 用**仓里同一份** dependency-cruiser 配置去跑，断言失败且报的是对应规则名。
 * 这样「门禁真的会失败」的证明跟着每次 pnpm test / CI 跑，不靠人记得手动验。
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const depcruiseBin = path.join(
  repoRoot,
  'node_modules',
  'dependency-cruiser',
  'bin',
  'dependency-cruiser.mjs',
);
const depcruiseConfig = path.join(repoRoot, 'packages', '.dependency-cruiser.js');

interface Fixture {
  dir: string;
}

const TSCONFIG = {
  compilerOptions: {
    target: 'es2023',
    module: 'nodenext',
    moduleResolution: 'nodenext',
    strict: true,
  },
  include: ['packages/**/*.ts', 'apps/**/*.ts'],
};

async function writeFixture(root: string, files: Record<string, string>): Promise<void> {
  await writeFile(path.join(root, 'tsconfig.json'), `${JSON.stringify(TSCONFIG, null, 2)}\n`);
  // 巡航入口两个目录都得存在，否则 depcruise 直接报「Can't open 'apps'」而不是规则命中。
  await mkdir(path.join(root, 'packages'), { recursive: true });
  await mkdir(path.join(root, 'apps'), { recursive: true });
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(root, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
}

interface RunResult {
  code: number;
  output: string;
}

function runDepcruise(cwd: string): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [depcruiseBin, '--config', depcruiseConfig, '--output-type', 'err', 'packages', 'apps'],
      { cwd, windowsHide: true },
      (error, stdout, stderr) => {
        const output = `${String(stdout)}\n${String(stderr)}`.trim();
        if (error && typeof error.code !== 'number') {
          reject(new Error(`依赖巡航没能跑起来：${String(error.message)}\n${output}`));
          return;
        }
        resolve({ code: error ? Number(error.code) : 0, output });
      },
    );
  });
}

describe('pnpm deps:check 的负例自测', () => {
  let base: string;
  const dirs: string[] = [];

  async function makeFixture(files: Record<string, string>): Promise<Fixture> {
    const dir = await mkdtemp(path.join(base, 'fixture-'));
    dirs.push(dir);
    await writeFixture(dir, files);
    return { dir };
  }

  beforeAll(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'psb-deps-gate-'));
    dirs.push(base);
  });

  afterAll(async () => {
    for (const dir of dirs.reverse()) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('干净样本必须通过（否则下面的失败可能是配置坏了，而不是规则生效）', async () => {
    const { dir } = await makeFixture({
      'packages/core-schema/src/index.ts': 'export const ok = true;\n',
      'packages/i18n/src/index.ts': 'export const locale = "zh-CN";\n',
    });

    const result = await runDepcruise(dir);
    expect(result.output).not.toContain('not valid');
    expect(result.code, result.output).toBe(0);
  });

  it('packages/* 引用 apps/* 时，F1 必须失败', async () => {
    const { dir } = await makeFixture({
      'packages/core-schema/src/index.ts':
        "import '../../../apps/studio/src/index.js';\n\nexport const ok = true;\n",
      'apps/studio/src/index.ts': 'export {};\n',
    });

    const result = await runDepcruise(dir);
    expect(result.code, result.output).not.toBe(0);
    expect(result.output).toContain('F1-packages-must-not-import-apps');
  });

  it('用包名引用内部包但没声明依赖时，必须失败', async () => {
    const { dir } = await makeFixture({
      'packages/core-schema/src/index.ts': "import '@psb/checks';\n\nexport const ok = true;\n",
      'packages/checks/src/index.ts': 'export const rule = 1;\n',
    });

    const result = await runDepcruise(dir);
    expect(result.code, result.output).not.toBe(0);
    expect(result.output).toMatch(
      /F4-core-schema-must-not-import-internal-packages|internal-imports-must-be-declared/,
    );
  });

  it('core-schema 碰 Node 内置模块时，F4 必须失败', async () => {
    const { dir } = await makeFixture({
      'packages/core-schema/src/index.ts':
        "import { readFile } from 'node:fs/promises';\n\nexport const ok = readFile;\n",
    });

    const result = await runDepcruise(dir);
    expect(result.code, result.output).not.toBe(0);
    expect(result.output).toContain('F4-core-schema-must-have-no-node-builtins');
  });

  it('ui-kit 引用业务包时，F3 必须失败', async () => {
    const { dir } = await makeFixture({
      'packages/ui-kit/src/index.ts':
        "import '../../../packages/validation/src/index.js';\n\nexport const ok = true;\n",
      'packages/validation/src/index.ts': 'export const validate = 1;\n',
    });

    const result = await runDepcruise(dir);
    expect(result.code, result.output).not.toBe(0);
    expect(result.output).toContain('F3-ui-must-not-import-business');
  });
});
