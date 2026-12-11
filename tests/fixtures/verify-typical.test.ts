/**
 * `tests/fixtures/typical` 的独立验收用例（testing.md §4.3）。
 *
 * 这条用例不依赖 `tests/unit/skill-cli/**`：它自己把夹具复制到
 * `tests/.tmp/fixtures/typical-<随机>`，用 `git init` 造出可提交的项目根，
 * 再依次跑 `check` 与 `build`，断言的是**契约**（退出码、信封、盘上产物），
 * 不是实现细节。所有落盘都只发生在 `tests/.tmp` 下，结束时清干净。
 *
 * 样本自带三条**预期 warning**（§4.3 的 code 覆盖清单）：
 * `page.catalog_target_missing`、`page.nav_missing_translation`、
 * `work.series_single_member`；它们不是失败，check 仍应退出 0。
 *
 * 模板侧还有第四条：`template.important_override`。但当前 `loadTemplate` 的成功分支
 * 把 warnings 丢掉了（`packages/templates/src/load.ts:336` 只回 `{ ok: true, value }`，
 * `types.ts:18` 的 `Result<T>` 没有 warnings 字段），`check` 也只取 `preset.snapshot`
 * （`packages/skill-cli/src/commands/check.ts:107-118`），所以它进不了任何信封。
 * 这里退一步用 `scanStyles` 直接断言夹具的 CSS **确实踩到了**这条分支，并把
 * 「warning 没有出口」记为已知缺口，而不是伪造一条永远看不到的诊断。
 */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { gitInit } from '../../packages/git-service/src/index.js';
import type { KernelDeps } from '../../packages/skill-cli/src/index.js';
import { main } from '../../packages/skill-cli/src/main.js';
import { loadTemplate, scanStyles } from '../../packages/templates/src/index.js';

const REPO_ROOT = process.cwd();
const TYPICAL_FIXTURE = join(REPO_ROOT, 'tests', 'fixtures', 'typical');
const BUILTIN_TEMPLATES = join(REPO_ROOT, 'tests', 'fixtures', 'legacy-test-templates');
const TMP_ROOT = join(REPO_ROOT, 'tests', '.tmp', 'fixtures');

/** 与 `tests/unit/skill-cli/helpers.ts` 相同的固定时钟：契约里时间只作展示。 */
const FIXED_NOW = new Date('2026-10-18T00:00:00.000Z');

const created: string[] = [];

afterAll(async () => {
  while (created.length > 0) {
    const dir = created.pop();
    // Windows 上句柄释放有延迟，删目录要带重试（同 `tests/fixtures/git-service/helpers.ts`）。
    if (dir !== undefined && existsSync(dir)) {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
    }
  }
});

/** 照抄 `tests/unit/skill-cli/helpers.ts` 的 `makeDeps`，只留本文件用得到的观测面。 */
function makeDeps(cwd: string): { deps: KernelDeps; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  let counter = 0;

  const deps: KernelDeps = {
    version: '0.0.0-test',
    appVersion: '0.0.0-test',
    builtinTemplatesDir: BUILTIN_TEMPLATES,
    now: () => FIXED_NOW,
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9D0${String(counter).padStart(2, '0')}F`.slice(0, 26);
    },
    env: {},
    cwd,
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  };
  return { deps, out, err };
}

interface DiagnosticLike {
  readonly code: string;
  readonly severity: string;
}

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly command: string;
  readonly errorKind?: string;
  readonly diagnostics?: readonly DiagnosticLike[];
  readonly value?: Record<string, unknown>;
}

async function run(
  argv: readonly string[],
  cwd: string,
): Promise<{ code: number; json: Envelope; out: string; err: string }> {
  const { deps, out, err } = makeDeps(cwd);
  const code = await main([...argv], deps);
  const stdout = out.join('');
  // skill-commands.md §3.2：stdout 只有一个 JSON 对象，LF 结尾。
  expect(stdout.endsWith('\n')).toBe(true);
  const lines = stdout.trimEnd().split('\n');
  expect(lines).toHaveLength(1);
  return { code, json: JSON.parse(lines[0] ?? '{}') as Envelope, out: stdout, err: err.join('') };
}

/**
 * check 成功时顶层 `diagnostics` 恒为 `[]`，warning 全在 `value.diagnostics`
 * （`check.ts` §5.2）；失败时两边都有，合起来看即可。
 */
function diagnosticsOf(envelope: Envelope): DiagnosticLike[] {
  const fromValue = envelope.value?.['diagnostics'];
  const list = Array.isArray(fromValue) ? fromValue : (envelope.diagnostics ?? []);
  return [...(list as readonly DiagnosticLike[])];
}

/** 逐项复制：`fs.cp` 源目录到已存在目标会多套一层，项目根就认不出来了。 */
async function copyTypicalFixture(): Promise<string> {
  const dir = join(TMP_ROOT, `typical-${randomUUID().slice(0, 8)}`);
  await mkdir(dir, { recursive: true });
  created.push(dir);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(dir, entry), { recursive: true });
  }
  return dir;
}

function manifestOf(dir: string, locale: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(join(dir, 'dist', locale, 'site-manifest.json'), 'utf8'),
  ) as Record<string, unknown>;
}

function pageCount(manifest: Record<string, unknown>): number {
  const pages = manifest['pages'];
  return Array.isArray(pages) ? pages.length : 0;
}

interface FixtureAsset {
  readonly id: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly originalPath: string;
}

describe('typical 夹具（testing.md §4.3）', () => {
  it('样本自身干净：无 .git/dist/依赖，assets.json 的 sha256 与真实字节一致', async () => {
    const entries = await readdir(TYPICAL_FIXTURE);
    expect(entries).toContain('project.json');
    expect(entries).toContain('content');
    expect(entries).toContain('templates');
    for (const forbidden of ['.git', 'node_modules', 'dist', 'pnpm-lock.yaml', '.lock']) {
      expect(entries).not.toContain(forbidden);
    }

    const assets = JSON.parse(
      await readFile(join(TYPICAL_FIXTURE, 'content', 'assets.json'), 'utf8'),
    ) as FixtureAsset[];
    expect(assets.length).toBe(11);

    for (const asset of assets) {
      const bytes = await readFile(join(TYPICAL_FIXTURE, asset.originalPath));
      // 8×8 PNG 的文件头，免得有人把占位文件换成别的格式。
      expect(bytes.subarray(0, 4).toString('hex')).toBe('89504e47');
      expect(bytes.length).toBe(asset.bytes);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      expect(sha256).toBe(asset.sha256);
    }
  });

  it('复制到临时目录后：git init → check 零错误 → build 成功，双语 dist 齐全', async () => {
    const dir = await copyTypicalFixture();

    const init = await gitInit(dir);
    expect(init.ok).toBe(true);

    // ---- check：样本只带预期 warning（0 错），退出码 0。
    const check = await run(['check', '--root', dir], dir);
    expect(check.json.command).toBe('check');
    expect(check.code).toBe(0);
    expect(check.json.ok).toBe(true);
    const counts = check.json.value?.['counts'] as Record<string, number> | undefined;
    expect(counts?.['error']).toBe(0);
    expect(counts?.['warning'] ?? 0).toBeGreaterThanOrEqual(3);

    const codes = diagnosticsOf(check.json).map((diagnostic) => diagnostic.code);
    // §4.3 的 code 覆盖清单，逐条证明样本真的踩到了这些分支。
    expect(codes).toContain('page.catalog_target_missing');
    expect(codes).toContain('page.nav_missing_translation');
    expect(codes).toContain('work.series_single_member');
    // 反过来：不该出现的结构性错误，出现即说明夹具写错了。
    expect(codes).not.toContain('template.breakpoint_unknown');
    expect(codes).not.toContain('address.duplicate');
    expect(codes).not.toContain('media.sha256_mismatch');
    // 样本只允许 §4.3 规划的 warning；多一条都说明夹具或代码发生了计划外的变化。
    // 模板侧三条先列进来：等 `loadTemplate` 的 warnings 接上信封后它们才会出现（见文件头）。
    const planned = new Set([
      'page.catalog_target_missing',
      'page.nav_missing_translation',
      'work.series_single_member',
      'template.important_override',
      'template.style_budget',
      'template.color_literal',
    ]);
    expect(codes.filter((code) => !planned.has(code))).toEqual([]);

    // 模板侧：`template.important_override` 目前没有出口（见文件头注释），退一步直接看
    // 扫描结果，证明 user-xx 的 CSS 真的覆盖了布局属性，且没有写死颜色、没有越界断点。
    const loaded = await loadTemplate(join(dir, 'templates', 'user-xx'), {
      renderContractVersion: 1,
    });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const findings = scanStyles(loaded.value);
    expect(findings.ok).toBe(true);
    if (!findings.ok) return;
    expect(findings.value.importantOverrides.length).toBeGreaterThan(0);
    expect(findings.value.colorLiterals).toEqual([]);
    const allowedBreakpoints = new Set([480, 767, 1120, 1600]);
    expect(
      findings.value.breakpoints
        .map((finding) => finding.breakpoint)
        .filter((breakpoint) => !allowedBreakpoints.has(breakpoint)),
    ).toEqual([]);

    // ---- build：从零产出双语 dist。
    const build = await run(['build', '--root', dir], dir);
    expect(build.code).toBe(0);
    expect(build.json.ok).toBe(true);
    expect(build.json.command).toBe('build');
    expect(build.json.value?.['locales']).toEqual(['zh-CN', 'en']);

    for (const locale of ['zh-CN', 'en']) {
      expect(existsSync(join(dir, 'dist', locale, 'index.html'))).toBe(true);
      expect(existsSync(join(dir, 'dist', locale, 'site-manifest.json'))).toBe(true);
    }
    // build-output.md §2：build-index.json 在 dist 根，一份索引覆盖所有语言。
    expect(existsSync(join(dir, 'dist', 'build-index.json'))).toBe(true);

    // 作品详情页在它自己的地址目录下；en 的作品详情页也真的落地了。
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'portfolio', 'index.html'))).toBe(true);
    expect(existsSync(join(dir, 'dist', 'en', 'series-ridge', 'index.html'))).toBe(true);

    const zh = manifestOf(dir, 'zh-CN');
    const en = manifestOf(dir, 'en');
    expect(zh['locale']).toBe('zh-CN');
    expect(zh['schemaVersion']).toBe(1);
    expect(zh['sourceLocale']).toBe('zh-CN');
    expect(en['locale']).toBe('en');

    // I-12（wave3 S4-a 起口径）：作品没有 customFields 时参数行不输出；G-8 后
    // detail.meta 常驻标题块（h1=作品名），容器不再整体缺席——「不输出」落在参数行。
    const detailHtml = (slug: string): string =>
      readFileSync(join(dir, 'dist', 'zh-CN', slug, 'index.html'), 'utf8');
    expect(detailHtml('series-ridge')).toContain('data-slot="detail.meta"');
    const river = detailHtml('single-river');
    expect(river).toContain('data-slot="detail.meta"');
    expect(river).toContain('<h1 class="tpl-title">河岸速写</h1>');
    expect(river).not.toContain('tpl-caption">地点'); // 参数行零条（页脚不是 caption p）
    const one = detailHtml('series-one');
    expect(one).toContain('data-slot="detail.meta"');
    expect(one).not.toMatch(/<p class="tpl-caption">[^<]+: /); // 无参数行

    // 双语页面总数 ≥ 页面实体数 × 2（en 少一页是故意的：about 没有 en 地址）。
    const pageEntities = (await readdir(join(dir, 'content', 'pages'))).length;
    expect(pageEntities).toBe(4);
    expect(pageCount(zh) + pageCount(en)).toBeGreaterThanOrEqual(pageEntities * 2);
    expect(pageCount(zh)).toBeGreaterThanOrEqual(pageEntities);
  });
});
