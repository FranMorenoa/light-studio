/**
 * 单测夹具：临时模板目录 + 一份能过 §11 全部 14 条校验的声明。
 *
 * 规格：docs/dev/testing.md §3.1（单元层无网络、无真实 Git、单文件 ≤2s）、§3.3
 * （`tests/.tmp/**` 是运行时工作副本，不进 Git）、§11 反例 7（测试不自己重算期望值——
 * 插槽名与版本号都从包里取，不在测试里手抄第二份真相）。
 *
 * 反例的做法统一是「先拿一份合法声明，再精确破坏其中一条」：这样每条用例只有一处差异，
 * 失败时能一眼看出是哪条校验没生效。
 */

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { Diagnostic, DiagnosticCode } from '../../../packages/core-schema/src/index.js';
import type {
  Result,
  TemplateBundle,
  TemplateManifest,
} from '../../../packages/templates/src/index.js';
import { makeOutsideRepoDir } from '../../support/scene.js';

/** 临时目录里那层模板目录名；必须与 `manifest.templateId` 一致（第 2 条校验）。 */
export const TEMPLATE_ID = 'demo-preset';

/** 运行时支持的模板契约版本（§2）；模板数据里写的也是这个值。 */
export const CONTRACT_VERSION = 1;

/** 内置模板的兼容性测试夹具目录（v1 模板已于 ADR-0101 / D-302 退役）。 */
export const BUILTIN_TEMPLATES_DIR = join(
  process.cwd(),
  'tests',
  'fixtures',
  'legacy-test-templates',
);

/** 默认样式：只用令牌，不写颜色字面量、不写断点——即「不触发第 11～14 条」的最小样式。 */
export const DEFAULT_STYLE = '.tpl-canvas {\n  color: var(--ink);\n}\n';

/** 一份通过全部 14 条校验的声明（§4）。 */
export function validManifest(): TemplateManifest {
  return {
    templateId: TEMPLATE_ID,
    version: '1.0.0',
    contractVersion: CONTRACT_VERSION,
    name: { 'zh-CN': '演示预设', 'en-US': 'Demo Preset' },
    slots: [
      { name: 'site.header', accepts: [], required: true },
      { name: 'page.body', accepts: ['catalog', 'section', 'gallery'], required: true },
      { name: 'page.footer', accepts: [], required: true },
    ],
    layouts: {
      home: ['site.header', 'page.body', 'page.footer'],
      about: ['site.header', 'page.body', 'page.footer'],
      gallery: ['site.header', 'page.body', 'page.footer'],
      'detail-preset': ['site.header', 'page.body', 'page.footer'],
      custom: ['site.header', 'page.body', 'page.footer'],
    },
    tokens: { allowed: ['--canvas', '--ink'] },
    styles: ['styles/main.css'],
  };
}

/**
 * 同一个声明的「可破坏副本」：负例里要能 `delete layouts.custom`、写非法值。
 *
 * 走一遍 JSON 往返而不是结构化克隆：`template.json` 本来就是从磁盘读成 `unknown` 的，
 * 这份副本与真实加载路径同形。
 */
export function validManifestJson(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(validManifest())) as Record<string, unknown>;
}

/**
 * 在系统临时目录的 `psb-tests/templates-<bucket>-*` 下建一个唯一目录，登记进
 * `created` 由调用方统一删。r112：不再使用固定 `tests/.tmp/<bucket>`。
 */
export async function makeTempDir(bucket: string, created: string[]): Promise<string> {
  const dir = await makeOutsideRepoDir(`templates-${bucket}`);
  created.push(dir);
  return dir;
}

/** Windows 上句柄释放有延迟，删目录要带重试。 */
export async function removeTempDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
}

/** 一次临时模板目录的构造参数；不给的字段用合法默认值。 */
export interface TemplateFixture {
  /** 写进 `template.json` 的声明对象（序列化成 JSON）。 */
  manifest?: unknown;
  /** 直接落盘的 `template.json` 原文；`null` 表示**不写这个文件**（第 1 条反例）。 */
  manifestText?: string | null;
  /** 模板内其它文件，键是相对 POSIX 路径。 */
  files?: Record<string, string>;
  /** 模板目录名；默认等于 `TEMPLATE_ID`（与声明一致）。 */
  dirName?: string;
}

/** 造一个临时模板目录并落盘，返回模板根目录的绝对路径。 */
export async function writeTemplateFixture(
  created: string[],
  fixture: TemplateFixture = {},
): Promise<string> {
  const tmp = await makeTempDir('templates', created);
  const root = join(tmp, fixture.dirName ?? TEMPLATE_ID);
  await mkdir(root, { recursive: true });

  if (fixture.manifestText !== null) {
    const manifestText =
      fixture.manifestText ?? `${JSON.stringify(fixture.manifest ?? validManifest(), null, 2)}\n`;
    await writeFile(join(root, 'template.json'), manifestText, 'utf8');
  }

  const files = fixture.files ?? { 'styles/main.css': DEFAULT_STYLE };
  for (const [relative, text] of Object.entries(files)) {
    const absolute = join(root, relative);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, text, 'utf8');
  }
  return root;
}

/** 只在内存里拼一个模板束，给 `scanStyles` / `checkSwapCompatibility` 这类纯函数用。 */
export function bundleOf(
  styles: Record<string, string> | string,
  manifest: TemplateManifest = validManifest(),
): TemplateBundle {
  const entries =
    typeof styles === 'string' ? ([['styles/main.css', styles]] as const) : Object.entries(styles);
  return {
    dir: join(process.cwd(), 'tests', '.tmp', 'templates', 'virtual'),
    manifest,
    styles: entries.map(([path, text]) => ({ path, text })),
    assets: [],
  };
}

/** 失败结果里的 code 序列；成功时返回空数组，便于 `toEqual([...])` 精确断言。 */
export function failureCodes(result: Result<unknown>): DiagnosticCode[] {
  return result.ok ? [] : result.diagnostics.map((entry) => entry.code);
}

/** 失败结果里的 params，按顺序；用于断言「定位信息没丢」。 */
export function failureParams(result: Result<unknown>): Record<string, unknown>[] {
  return result.ok ? [] : result.diagnostics.map((entry) => ({ ...entry.params }));
}

/** 失败结果里的完整诊断。 */
export function failureDiagnostics(result: Result<unknown>): Diagnostic[] {
  return result.ok ? [] : result.diagnostics;
}
