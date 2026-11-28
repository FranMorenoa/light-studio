import type { Diagnostic, DiagnosticParamValue } from '@psb/core-schema';

import type { Result } from './types.js';

export type AdaptationReason =
  | 'css-parse'
  | 'selector-parse'
  | 'selector-global'
  | 'at-rule-unsupported'
  | 'namespace-collision'
  | 'html-reference';

export interface AdaptationContext {
  readonly blockId: string;
  readonly resource: string;
  readonly targetId?: string;
}

export const INSTANCE_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u;

export function adaptationDiagnostic(
  context: AdaptationContext,
  reason: AdaptationReason,
): Diagnostic {
  return {
    code: 'block.adaptation_unsupported',
    severity: 'error',
    params: {
      blockId: context.blockId,
      resource: context.resource,
      reason,
    } satisfies Record<string, DiagnosticParamValue>,
    target: {
      kind: 'artifact',
      id: context.targetId ?? `${context.blockId}/${context.resource}`,
    },
  };
}

export function adaptationFailure<T>(
  context: AdaptationContext,
  reason: AdaptationReason,
): Result<T> {
  return { ok: false, diagnostics: [adaptationDiagnostic(context, reason)] };
}

export function isValidInstanceId(value: string): boolean {
  return INSTANCE_ID_PATTERN.test(value);
}
