/**
 * 诊断构造的单一入口。
 *
 * 规则只输出 `{ code, severity, params, target }`，不拼句子（AGENTS.md §3.3）：本包任何
 * 位置都不出现中文/英文字符串拼接，文案由 code 查表。集中的好处是「本包到底会吐哪些
 * code」在一处可数，且 severity 不会在某个分支里被写歪。
 */
import type {
  Diagnostic,
  DiagnosticCode,
  DiagnosticParamValue,
  DiagnosticTarget,
} from '@psb/core-schema';

/** 构造一条诊断所需的全部输入。 */
export interface DiagnosticInput {
  /** diagnostics.md / diagnostics.ts 里已登记的 code，本包只用 `template.*`。 */
  readonly code: DiagnosticCode;
  /** 严重级；与 diagnostics.md 的 code 表一致，调用点显式给出以免默认值漂移。 */
  readonly severity: Diagnostic['severity'];
  /** 文案参数，键名照 diagnostics.md 的 params 列表。 */
  readonly params: Record<string, DiagnosticParamValue>;
  /** 出问题的对象。 */
  readonly target: DiagnosticTarget;
  /** 可选证据：文件路径与行范围。 */
  readonly evidence?: Diagnostic['evidence'];
}

/** 构造一条诊断；证据字段存在时才写入（`exactOptionalPropertyTypes` 下不能写字面 undefined）。 */
export function diagnostic(input: DiagnosticInput): Diagnostic {
  const base = {
    code: input.code,
    severity: input.severity,
    params: input.params,
    target: input.target,
  };
  return input.evidence === undefined ? base : { ...base, evidence: input.evidence };
}

/** 把路径规范成 POSIX 形式的相对路径，用于 `artifact` 的 id 与样式文件键。 */
export function toPosixPath(value: string): string {
  return value.split('\\').join('/');
}
