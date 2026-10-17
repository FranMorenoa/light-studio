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

  it('下层 media 用值导入引用上层 project-io 时，F5 必须失败', async () => {
    // L1 media 的允许集合只有 L0（core-schema、ui-tokens），L2 project-io 不在里面；
    // 这里故意用值导入（不是 import type），证明 F5 连普通边都拦。
    const { dir } = await makeFixture({
      'packages/media/src/index.ts':
        "import '../../../packages/project-io/src/index.js';\n\nexport const ok = true;\n",
      'packages/project-io/src/index.ts': 'export const readBytes = 1;\n',
    });

    const result = await runDepcruise(dir);
    expect(result.code, result.output).not.toBe(0);
    expect(result.output).toContain('F5-media-must-not-import-upward');
  });

  it('下层 site-runtime 用 import type 引用上层 validation 时，F5 也必须失败', async () => {
    // F5 明文要求「import type 也算边」：L7 site-runtime 的允许集合里没有 L5 validation，
    // 即便这条边只是类型，也必须拦下来，否则编译期能引用、运行期靠注入就能绕过分层。
    const { dir } = await makeFixture({
      'packages/site-runtime/src/index.ts':
        "import type { Validation } from '../../../packages/validation/src/index.js';\n\nexport const ok = true;\n",
      'packages/validation/src/index.ts':
        'export interface Validation {\n  readonly ok: boolean;\n}\n',
    });

    const result = await runDepcruise(dir);
    expect(result.code, result.output).not.toBe(0);
    expect(result.output).toContain('F5-site-runtime-must-not-import-upward');
  });

  it('compose 用 import type + as unknown as 引用未声明的 project-io 时，F8 必须失败', async () => {
    // L6 compose → L2 project-io 是**允许**边（F5 不该报），但 compose 的 package.json 只声明了
    // @psb/core-schema，所以这条 type-only 边就是「声明无依赖、运行时靠注入」的假边界，归 F8 管。
    const { dir } = await makeFixture({
      'packages/compose/package.json': `${JSON.stringify({
        name: '@psb/compose',
        private: true,
        dependencies: { '@psb/core-schema': 'workspace:*' },
      })}\n`,
      'packages/compose/src/index.ts':
        "import type { Validation } from '../../../packages/project-io/src/index.js';\n\nexport const fake = (input: unknown) => input as unknown as Validation;\n",
      'packages/project-io/src/index.ts':
        'export interface Validation {\n  readonly ok: boolean;\n}\n',
    });

    const result = await runDepcruise(dir);
    expect(result.code, result.output).not.toBe(0);
    expect(result.output).toContain('F8-compose-must-not-type-only-import-undeclared');
    // F5 是 L6→L2 允许边，唯一命中者必须是 F8（否则这条断言证明不了 F8 真的在干活）。
    expect(result.output).not.toContain('F5-compose-must-not-import-upward');
  });
});
