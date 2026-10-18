/**
 * 规则执行与结论装配（`checks.md` §3 / §5 / §7，`skill-commands.md` §3.3）。
 *
 * 分工按 `packages.md` 走：**判决**在 `packages/checks` 的 12 个纯函数里，**结论形状与
 * 阻塞语义**在 `packages/validation`，本文件只做「调谁、按什么顺序、退出码由什么决定」。
 *
 * 两个契约缺口（手记 E-02 / E-03），这里不自己发明语义，只做最小可行并标注：
 * 1. `validation` 导出里**没有** `runChecks` / `computeConclusion`（`packages.md` §5.7 写了），
 *    所以结论对象由本文件按 `checks.md` §5 的字段表拼；`inputs` / `inputDigest` 取「该级别
 *    实际读到的源文件集合」，不是 compose 记录的逐页输入集（§5 要求后者，需要 compose 回传）。
 * 2. `RuleDescriptor` 没有 `level` 字段（§5.6 的接口里也没有），而 §5 的结论必须带 `level`；
 *    这里用 `checks.md` §3 的小节分组硬编码一张 `RULE_LEVEL` 表，并在手记里列为待拍板。
 */

import {
  RULES,
  emit,
  runRule,
  type CheckInput,
  type RuleDescriptor,
  type RuleId,
} from '@psb/checks';
import type { Diagnostic } from '@psb/core-schema';
import { scopeDigest, type Sha256Hex } from '@psb/project-io';
import { aggregateDiagnostics } from '@psb/validation';

import type { EnvelopeConclusionSummary } from './envelope.js';

/** 四级检查时机；`verify` 只用 `publish`。 */
export type CheckLevel = 'save' | 'relation' | 'source' | 'publish';

/**
 * 规则 → 检查时机（`checks.md` §3 的小节分组，逐条对过）：
 * §3.1 save = CHK-01…05，§3.2 relation = CHK-06…09，§3.3 source = CHK-10…11，§3.4 publish = CHK-12。
 */
export const RULE_LEVEL: Readonly<Record<RuleId, CheckLevel>> = {
  'CHK-01': 'save',
  'CHK-02': 'save',
  'CHK-03': 'save',
  'CHK-04': 'save',
  'CHK-05': 'save',
  'CHK-06': 'relation',
  'CHK-07': 'relation',
  'CHK-08': 'relation',
  'CHK-09': 'relation',
  'CHK-10': 'source',
  'CHK-11': 'source',
  'CHK-12': 'publish',
};

/** 一条结论（`checks.md` §5 的字段表，一字不改）。 */
export interface Conclusion {
  readonly checkId: string;
  readonly ruleId: string;
  readonly level: CheckLevel;
  readonly verdict: 'pass' | 'fail' | 'stale' | 'unknown';
  readonly diagnostics: readonly Diagnostic[];
  readonly inputs: readonly string[];
  readonly inputDigest: string;
  readonly externalInputs: readonly string[];
  readonly checkedAt: string;
}

export interface CheckRunOptions {
  /** 要跑的级别；空数组 = 全部。 */
  readonly levels: readonly CheckLevel[];
  /** `--only`：命中即只跑这些规则（§5.2：与 `--level` 同时给时 `--only` 赢）。 */
  readonly only?: readonly string[];
  /** 结论绑定的源文件（`path` 相对项目根），用于 `inputs` / `inputDigest`。 */
  readonly inputs: readonly { readonly path: string; readonly sha256: string }[];
  /** 外部输入（git 状态等），进 `externalInputs`。 */
  readonly externalInputs?: readonly string[];
  readonly checkedAt: string;
  readonly sha256Hex: Sha256Hex;
  /**
   * 读盘层补进来的事实：一处产物都没有（§5.2 末条）。
   *
   * `checks.md` §8 第 6 条禁止规则自己读盘，所以 CHK-12 只能判别人给的
   * `ArtifactSnapshot`；没有快照时它返回空数组——那会让「dist 不存在」变成通过，
   * 与 §5.2「verdict stale + `build.stale` + 退出 1」直接冲突。这条事实由读盘层补，
   * 本层只把它派给 CHK-12（手记 E-04）。
   */
  readonly artifactMissing?: boolean;
}

export interface CheckRun {
  readonly conclusions: readonly Conclusion[];
  readonly diagnostics: readonly Diagnostic[];
  /** 任一 fail、或发布级 stale ⇒ 1；其余 0（§3.3）。 */
  readonly exitCode: 0 | 1;
}

function selectRules(options: CheckRunOptions): readonly RuleDescriptor[] {
  if (options.only !== undefined && options.only.length > 0) {
    const wanted = new Set(options.only);
    return RULES.filter((rule) => wanted.has(rule.id));
  }
  const wanted = new Set(options.levels);
  return RULES.filter((rule) => wanted.has(RULE_LEVEL[rule.id]));
}

/**
 * 判定一条结论的 `verdict`。
 *
 * - 任一 `error` ⇒ `fail`；
 * - 发布级的 `build.stale` ⇒ `stale`（§5.2：dist 缺失不是错误，是「过期」，且仍退出 1）；
 * - 剩下全 `pass`。
 *
 * 注意 `warning` 不改 verdict（§3.3：warn/info 永不影响退出码）。
 */
function verdictOf(
  rule: RuleDescriptor,
  diagnostics: readonly Diagnostic[],
): Conclusion['verdict'] {
  const hasError = diagnostics.some((item) => item.severity === 'error');
  if (
    RULE_LEVEL[rule.id] === 'publish' &&
    diagnostics.some((item) => item.code === 'build.stale')
  ) {
    return 'stale';
  }
  return hasError ? 'fail' : 'pass';
}

/** 跑一组规则，产出一组结论（顺序 = `RULES` 顺序 = `checks.md` §7 的执行顺序）。 */
export function runChecks(input: CheckInput, options: CheckRunOptions): CheckRun {
  const rules = selectRules(options);
  const inputs = options.inputs
    .map((entry) => entry.path)
    .slice()
    .sort();
  const inputDigest = scopeDigest(
    options.inputs.map((entry) => ({ path: entry.path, sha256: entry.sha256 })),
    options.sha256Hex,
  );
  const externalInputs = [...(options.externalInputs ?? [])].sort();

  const conclusions: Conclusion[] = [];
  const allDiagnostics: Diagnostic[] = [];

  for (const rule of rules) {
    const execution =
      rule.id === 'CHK-12' && options.artifactMissing === true
        ? { diagnostics: missingArtifact() }
        : runRule(rule, input, { stage: RULE_LEVEL[rule.id] });
    const verdict = verdictOf(rule, execution.diagnostics);
    conclusions.push({
      checkId: `${rule.id}:${options.checkedAt}`,
      ruleId: rule.id,
      level: RULE_LEVEL[rule.id],
      verdict,
      diagnostics: execution.diagnostics,
      inputs,
      inputDigest,
      externalInputs,
      checkedAt: options.checkedAt,
    });
    allDiagnostics.push(...execution.diagnostics);
  }

  const diagnostics = aggregateDiagnostics(allDiagnostics);
  const exitCode: 0 | 1 = conclusions.some(
    (item) => item.verdict === 'fail' || (item.level === 'publish' && item.verdict === 'stale'),
  )
    ? 1
    : 0;

  return { conclusions, diagnostics, exitCode };
}

/** §5.2 末条：没有任何产物 → CHK-12 的结论是 `stale`，码 `build.stale`（warning 级）。 */
function missingArtifact(): readonly Diagnostic[] {
  return [
    emit('build.stale', { scopes: 'all', manifestPath: 'dist' }, { kind: 'artifact', id: 'dist' }),
  ];
}

/** 结论 → 信封摘要（`envelope.ts` 只认这四个字段）。 */
export function summarize(
  conclusions: readonly Conclusion[],
): readonly EnvelopeConclusionSummary[] {
  return conclusions.map((item) => ({
    ruleId: item.ruleId,
    level: item.level,
    verdict: item.verdict,
    diagnostics: item.diagnostics,
  }));
}

/** `usage` 之外，`--level` 的取值域也只看这张表。 */
export const CHECK_LEVELS: readonly CheckLevel[] = ['save', 'relation', 'source', 'publish'];

/** 给命令层用：结论里所有 `error` 诊断（阻塞项，§3.3 顶层 `diagnostics[]` 只放这些）。 */
export function blockingDiagnostics(run: CheckRun): readonly Diagnostic[] {
  if (run.exitCode === 0) {
    return [];
  }
  // 发布级 `stale` 也是失败（退出码 1），它的 `build.stale` 是 warning 级，
  // 所以不能只挑 severity === 'error'——否则顶层 diagnostics[] 会空着，
  // 调用方看不到「为什么失败」。
  const stale = run.conclusions.some(
    (item) => item.level === 'publish' && item.verdict === 'stale',
  );
  return run.diagnostics.filter(
    (item) => item.severity === 'error' || (stale && item.code === 'build.stale'),
  );
}

/** 兜底：规则抛出的 `check.rule_crashed` 属于程序 bug（退出码 5），由命令层转 `internal`。 */
export function hasRuleCrashed(run: CheckRun): boolean {
  return run.diagnostics.some((item) => item.code === 'check.rule_crashed');
}
