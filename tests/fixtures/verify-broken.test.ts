/**
 * 坏样本夹具的验收（`docs/dev/testing.md` §4.4）。
 *
 * 每个 case 是一个**独立项目**，只带一处故障；期望写在目录内的
 * `<case>.expected.json`（§4.1：只记 code / severity / target / 关键 params）。
 *
 * 断言口径：
 * 1. 期望里的 `codes` 集合 ⊆ 实际 `diagnostics[].code` 集合（允许样本附带其它
 *    无关 warning，但那样必须在 expected.json 的 `note` 里说明；本轮六个样本都
 *    只剩目标 code）；
 * 2. 期望里每条 check 的 `severity` / `target` / `params`（键的子集）与真实诊断一致，
 *    防止规则悄悄改形状；
 * 3. 命令面：check / build 的退出码，`dist/` 有没有被写，`project.json` 有没有被改。
 *
 * 两个例外写在各自用例的注释里：`schema-too-new` 走版本门（errorKind=version，退出码 6），
 * 不进 `diagnostics[]`；`sha-mismatch` 的 code 当前实现不产出，用例 `it.skip`。
 *
 * 落盘只在 `tests/.tmp/fixtures/broken-<case>-<随机>`，用例结束即删。
 */

import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit } from '../../packages/git-service/src/index.js';
import { EXIT_BY_ERROR_KIND } from '../../packages/skill-cli/src/envelope.js';
import { main } from '../../packages/skill-cli/src/main.js';

import { makeDeps } from '../unit/skill-cli/helpers.js';

const REPO_ROOT = process.cwd();
const BROKEN_ROOT = join(REPO_ROOT, 'tests', 'fixtures', 'broken');
const TMP_ROOT = join(REPO_ROOT, 'tests', '.tmp', 'fixtures');

const CASES = [
  'missing-original',
  'sha-mismatch',
  'dup-slug',
  'cover-not-in-members',
  'missing-layout',
  'schema-too-new',
] as const;

type CaseName = (typeof CASES)[number];

interface Target {
  readonly kind: string;
  readonly id: string;
}

interface Diagnostic {
  readonly code: string;
  readonly severity: string;
  readonly target?: Target;
  readonly params?: Record<string, unknown>;
}

interface ExpectedCheck {
  readonly code: string;
  readonly severity: string;
  readonly target?: Target;
  readonly params?: Record<string, unknown>;
}

interface Expected {
  readonly codes: readonly string[];
  readonly checks: readonly ExpectedCheck[];
  readonly note?: string;
}

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly errorKind?: string;
  readonly state?: { readonly found: number; readonly supported: number };
  readonly diagnostics?: readonly Diagnostic[];
  readonly value?: {
    readonly diagnostics?: readonly Diagnostic[];
    readonly conclusions?: readonly { readonly diagnostics?: readonly Diagnostic[] }[];
  };
}

const staged: string[] = [];

afterEach(async () => {
  while (staged.length > 0) {
    const dir = staged.pop();
    // Windows 上句柄释放有延迟，删目录要带重试（同 `tests/fixtures/git-service/helpers.ts`）。
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
    }
  }
});

function expectedPath(caseName: CaseName): string {
  return join(BROKEN_ROOT, caseName, `${caseName}.expected.json`);
}

/** 把样本复制到 `tests/.tmp/fixtures/broken-<case>-<随机>` 并 `git init`。 */
async function stage(caseName: CaseName): Promise<{
  dir: string;
  expected: Expected;
  projectJson: string;
}> {
  await mkdir(TMP_ROOT, { recursive: true });
  const dir = join(TMP_ROOT, `broken-${caseName}-${randomUUID().slice(0, 8)}`);
  await mkdir(dir, { recursive: true });
  staged.push(dir);

  const source = join(BROKEN_ROOT, caseName);
  for (const entry of await readdir(source)) {
    if (entry.endsWith('.expected.json')) continue;
    await cp(join(source, entry), join(dir, entry), { recursive: true });
  }

  const init = await gitInit(dir);
  expect(init.ok, `git init 失败：${caseName}`).toBe(true);

  const expected = JSON.parse(await readFile(expectedPath(caseName), 'utf8')) as Expected;
  const projectJson = await readFile(join(dir, 'project.json'), 'utf8');
  return { dir, expected, projectJson };
}

/** 跑一条命令，解析唯一一行 stdout（`skill-commands.md` §3.1）。 */
async function invoke(
  argv: readonly string[],
  cwd: string,
): Promise<{ code: number; json: Envelope }> {
  const { deps, out } = makeDeps(cwd);
  const code = await main([...argv], deps);
  const stdout = out.join('');
  expect(stdout.endsWith('\n'), 'stdout 必须以换行结尾').toBe(true);
  const lines = stdout.trimEnd().split('\n');
  expect(lines, 'stdout 只能有一行 JSON').toHaveLength(1);
  return { code, json: JSON.parse(lines[0] ?? '{}') as Envelope };
}

/**
 * 收全部诊断：阻塞结论在顶层 `diagnostics[]`，规则产物在 `value.diagnostics[]`
 * 与 `value.conclusions[].diagnostics[]`；三处会互相重复，按内容去重。
 */
function diagnosticsOf(json: Envelope): readonly Diagnostic[] {
  const all: Diagnostic[] = [...(json.diagnostics ?? [])];
  for (const conclusion of json.value?.conclusions ?? []) {
    all.push(...(conclusion.diagnostics ?? []));
  }
  all.push(...(json.value?.diagnostics ?? []));

  const seen = new Set<string>();
  return all.filter((diagnostic) => {
    const key = JSON.stringify([diagnostic.code, diagnostic.target, diagnostic.params]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 期望的 codes ⊆ 实际 codes，并逐条核对 severity / target / 关键 params。 */
function expectDiagnostics(actual: readonly Diagnostic[], expected: Expected): void {
  const byCode = new Map(actual.map((diagnostic) => [diagnostic.code, diagnostic]));
  const missing = expected.codes.filter((code) => !byCode.has(code));
  expect(
    missing,
    `缺诊断 code：${missing.join(', ')}；实际收到：${[...byCode.keys()].join(', ') || '（无）'}`,
  ).toEqual([]);

  for (const want of expected.checks) {
    const got = byCode.get(want.code);
    expect(got, `实际诊断里找不到 ${want.code}`).toBeDefined();
    expect(got?.severity, `${want.code} 的 severity`).toBe(want.severity);
    if (want.target !== undefined) {
      expect(got?.target, `${want.code} 的 target`).toEqual(want.target);
    }
    if (want.params !== undefined) {
      // 只核对 expected.json 里写下的关键键，不锁实现多给的字段（§4.1）。
      expect(got?.params, `${want.code} 的 params`).toMatchObject(want.params);
    }
  }
}

describe('broken 夹具的元信息', () => {
  it('六个 case 各有一份 expected.json，且 checks 与 codes 对得上', async () => {
    for (const caseName of CASES) {
      expect(existsSync(join(BROKEN_ROOT, caseName, 'project.json')), caseName).toBe(true);
      const expected = JSON.parse(await readFile(expectedPath(caseName), 'utf8')) as Expected;
      expect(expected.codes.length, caseName).toBeGreaterThan(0);
      expect(new Set(expected.checks.map((check) => check.code)), caseName).toEqual(
        new Set(expected.codes),
      );
      expect(
        expected.checks.every((check) => check.severity === 'error'),
        caseName,
      ).toBe(true);
    }
  });
});

describe('missing-original：原图被删', () => {
  it('check 与 build 都报 media.missing_original（error），且不写 dist', async () => {
    const { dir, expected, projectJson } = await stage('missing-original');

    const check = await invoke(['check', '--root', dir], dir);
    expect(check.code, '保存级检查有阻塞结论 ⇒ 退出码 1').toBe(1);
    expectDiagnostics(diagnosticsOf(check.json), expected);

    const build = await invoke(['build', '--root', dir], dir);
    expect(build.code, '构建前先跑检查 ⇒ 退出码 1').toBe(1);
    expectDiagnostics(diagnosticsOf(build.json), expected);

    expect(existsSync(join(dir, 'dist', 'index.html'))).toBe(false);
    expect(await readFile(join(dir, 'project.json'), 'utf8')).toBe(projectJson);
  }, 60_000);
});

describe('sha-mismatch：原图内容被换', () => {
  // code 未实现：`packages/checks/src/index.ts:997` 的哈希比对要求
  // `assetFileFacts()[].sha256 !== undefined`，而 `packages/skill-cli/src/check-input.ts:104-116`
  // 只返回 `{ exists, readable, bytes }`；`build` 也不重算原图哈希。
  // 样本本身是有效的（同尺寸不同字节、文件名不变），等保存级/发布级补上 stat+哈希再打开。
  it.skip('media.sha256_mismatch（当前实现不产出，见 expected.json 的 note）', async () => {
    const { dir, expected } = await stage('sha-mismatch');

    const check = await invoke(['check', '--root', dir], dir);
    expectDiagnostics(diagnosticsOf(check.json), expected);

    const build = await invoke(['build', '--root', dir], dir);
    expectDiagnostics(diagnosticsOf(build.json), expected);
  }, 60_000);
});

describe('dup-slug：两个地址撞车', () => {
  it('check 与 build 都报 address.duplicate（error），且不写 dist', async () => {
    const { dir, expected, projectJson } = await stage('dup-slug');

    const check = await invoke(['check', '--root', dir], dir);
    expect(check.code).toBe(1);
    expectDiagnostics(diagnosticsOf(check.json), expected);

    const build = await invoke(['build', '--root', dir], dir);
    expect(build.code).toBe(1);
    expectDiagnostics(diagnosticsOf(build.json), expected);

    expect(existsSync(join(dir, 'dist'))).toBe(false);
    expect(await readFile(join(dir, 'project.json'), 'utf8')).toBe(projectJson);
  }, 60_000);
});

describe('cover-not-in-members：封面不是组照成员', () => {
  it('check 与 build 都报 work.cover_not_in_members（error），且不写 dist', async () => {
    const { dir, expected, projectJson } = await stage('cover-not-in-members');

    const check = await invoke(['check', '--root', dir], dir);
    expect(check.code).toBe(1);
    expectDiagnostics(diagnosticsOf(check.json), expected);

    const build = await invoke(['build', '--root', dir], dir);
    expect(build.code).toBe(1);
    expectDiagnostics(diagnosticsOf(build.json), expected);

    expect(existsSync(join(dir, 'dist'))).toBe(false);
    expect(await readFile(join(dir, 'project.json'), 'utf8')).toBe(projectJson);
  }, 60_000);
});

describe('missing-layout：模板缺一类页面的版式', () => {
  it('check 与 build 都报 template.missing_layout（error），build 不写 dist、不改 project.json', async () => {
    const { dir, expected, projectJson } = await stage('missing-layout');

    const check = await invoke(['check', '--root', dir], dir);
    expect(check.code).toBe(1);
    expectDiagnostics(diagnosticsOf(check.json), expected);

    const build = await invoke(['build', '--root', dir], dir);
    expect(build.code, '构建被源码级阻塞结论拦下 ⇒ 退出码 1').toBe(1);
    expectDiagnostics(diagnosticsOf(build.json), expected);

    // 「模板不出现」：构建拒绝，dist 根本没建，更没有该模板渲染出的页面。
    expect(existsSync(join(dir, 'dist'))).toBe(false);
    expect(await readFile(join(dir, 'project.json'), 'utf8')).toBe(projectJson);
  }, 60_000);
});

describe('schema-too-new：schemaVersion 高于程序支持', () => {
  it('check 与 build 都被版本门拦下：退出码 6（errorKind=version），不写 dist、不改 project.json', async () => {
    const { dir, expected, projectJson } = await stage('schema-too-new');

    // G2-19：版本门在规则之前（`packages/skill-cli/src/project.ts` 的 versionGate），
    // 所以这条故障**不进** `diagnostics[]`，而是 errorKind=version + state。
    // 退出码跟着契约走（`skill-commands.md` §3.3：version ⇒ 6），不是 2。
    const check = await invoke(['check', '--root', dir], dir);
    expect(check.code).toBe(EXIT_BY_ERROR_KIND.version);
    expect(check.json.ok).toBe(false);
    expect(check.json.errorKind).toBe('version');
    expect(diagnosticsOf(check.json)).toEqual([]);

    const build = await invoke(['build', '--root', dir], dir);
    expect(build.code).toBe(EXIT_BY_ERROR_KIND.version);
    expect(build.json.errorKind).toBe('version');
    expect(diagnosticsOf(build.json)).toEqual([]);

    // 版本门载荷就是 `project.schema_too_new` 的 params 契约（found / supported）。
    const want = expected.checks[0];
    expect(check.json.state).toMatchObject(want?.params ?? {});
    expect(build.json.state).toMatchObject(want?.params ?? {});

    expect(existsSync(join(dir, 'dist'))).toBe(false);
    expect(await readFile(join(dir, 'project.json'), 'utf8')).toBe(projectJson);
  }, 60_000);
});
