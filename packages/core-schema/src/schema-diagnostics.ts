/**
 * zod 校验错误 → 结构诊断：只给 { code, severity, params, target }，不拼句子。
 * 契约：
 * - docs/specs/diagnostics.md §7：schema 级错误不进 46 条 code 表，由 core-schema 静态产出，
 *   caller 走 Result.ok=false；这里用 `schema.` 前缀自成一族。
 * - docs/specs/diagnostics.md §5：params 只放机器值，用户标题等文本不得进入。
 * - docs/ARCHITECTURE.md §6：规则只输出结构，文案按 code 查表。
 */
import type { z } from 'zod';

/** 诊断严重级；schema 级错误一律 error（docs/specs/diagnostics.md §2）。 */
export type Severity = 'error' | 'warning' | 'info';

/** 诊断目标类型（docs/specs/diagnostics.md §4）。 */
export type DiagnosticTargetKind =
  | 'asset'
  | 'work'
  | 'collection'
  | 'page'
  | 'module'
  | 'project'
  | 'address'
  | 'artifact'
  | 'repo'
  | 'check';

/** 诊断目标；id 由调用方按 §4 规则拼（module 用 `<pageId>#<moduleIndex>`）。 */
export interface DiagnosticTarget {
  readonly kind: DiagnosticTargetKind;
  readonly id: string;
}

/** 允许进 params 的机器值；文案在 i18n 查表（docs/specs/diagnostics.md §5）。 */
export type DiagnosticParamValue = string | number | boolean | string[];

/** schema 级诊断 code；是 zod 结构错误的稳定投影，不属于 46 条业务 code。 */
export type SchemaDiagnosticCode =
  | 'schema.invalid_type'
  | 'schema.invalid_value'
  | 'schema.too_big'
  | 'schema.too_small'
  | 'schema.invalid_format'
  | 'schema.not_multiple_of'
  | 'schema.unrecognized_keys'
  | 'schema.invalid_union'
  | 'schema.invalid_key'
  | 'schema.invalid_element'
  | 'schema.custom';

/** 结构诊断：不含 message / input，也不含渲染后的句子。 */
export interface SchemaDiagnostic {
  readonly code: SchemaDiagnosticCode;
  readonly severity: Severity;
  readonly params: Record<string, DiagnosticParamValue>;
  readonly target: DiagnosticTarget;
}

const SCHEMA_CODES = {
  invalid_type: 'schema.invalid_type',
  invalid_value: 'schema.invalid_value',
  too_big: 'schema.too_big',
  too_small: 'schema.too_small',
  invalid_format: 'schema.invalid_format',
  not_multiple_of: 'schema.not_multiple_of',
  unrecognized_keys: 'schema.unrecognized_keys',
  invalid_union: 'schema.invalid_union',
  invalid_key: 'schema.invalid_key',
  invalid_element: 'schema.invalid_element',
  custom: 'schema.custom',
} as const satisfies Record<string, SchemaDiagnosticCode>;

function toSchemaCode(code: string | undefined): SchemaDiagnosticCode {
  if (code !== undefined && Object.hasOwn(SCHEMA_CODES, code)) {
    return SCHEMA_CODES[code as keyof typeof SCHEMA_CODES];
  }
  // 未来 zod 新增 issue code 时退到 custom，保持闭集与契约稳定。
  return 'schema.custom';
}

/** JSON Pointer 风格路径；根为 ""，`~` 与 `/` 按 RFC 6901 转义。 */
function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((segment) => `/${String(segment).replaceAll('~', '~0').replaceAll('/', '~1')}`)
    .join('');
}

function toParamValue(value: number | bigint): number | string {
  return typeof value === 'bigint' ? value.toString() : value;
}

function paramsFor(issue: z.core.$ZodIssue): Record<string, DiagnosticParamValue> {
  const params: Record<string, DiagnosticParamValue> = { path: formatPath(issue.path) };

  switch (issue.code) {
    case 'invalid_type':
      params['expected'] = issue.expected;
      break;
    case 'invalid_value':
      params['values'] = issue.values.map((value) => String(value));
      break;
    case 'too_big':
      params['origin'] = issue.origin;
      params['maximum'] = toParamValue(issue.maximum);
      if (issue.inclusive !== undefined) params['inclusive'] = issue.inclusive;
      break;
    case 'too_small':
      params['origin'] = issue.origin;
      params['minimum'] = toParamValue(issue.minimum);
      if (issue.inclusive !== undefined) params['inclusive'] = issue.inclusive;
      break;
    case 'invalid_format':
      params['format'] = issue.format;
      if ('pattern' in issue && typeof issue.pattern === 'string') {
        params['pattern'] = issue.pattern;
      }
      break;
    case 'not_multiple_of':
      params['divisor'] = issue.divisor;
      break;
    case 'unrecognized_keys':
      params['keys'] = [...issue.keys];
      break;
    case 'invalid_union':
      // 判别联合值不匹配时 zod 会带上 discriminator 与 options；普通联合没有。
      if ('discriminator' in issue && typeof issue.discriminator === 'string') {
        params['discriminator'] = issue.discriminator;
      }
      if ('options' in issue && Array.isArray(issue.options)) {
        params['options'] = issue.options.map((option) => String(option));
      }
      break;
    case 'invalid_key':
    case 'invalid_element':
      params['origin'] = issue.origin;
      break;
    case 'custom':
      // 只复制机器值；字符串可能夹带用户标题，按 §5 丢弃。
      if ('params' in issue && issue.params !== undefined) {
        for (const [key, value] of Object.entries(issue.params)) {
          if (typeof value === 'number' || typeof value === 'boolean') {
            params[key] = value;
          }
        }
      }
      break;
    default:
      break;
  }

  return params;
}

/**
 * 把一次 `safeParse` 失败映射成结构诊断列表，顺序与 zod issue 顺序一致。
 * target 由调用方给出：整份 project.json 用 project，单实体更新用对应实体。
 */
export function toSchemaDiagnostics(
  error: z.ZodError,
  target: DiagnosticTarget,
): SchemaDiagnostic[] {
  return error.issues.map((issue) => ({
    code: toSchemaCode(issue.code),
    severity: 'error',
    params: paramsFor(issue),
    target,
  }));
}
