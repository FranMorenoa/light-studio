/**
 * check-skill-commands.mjs 的类型声明（脚本本体是 .mjs，根 tsconfig 无 allowJs；
 * 单测从 tests 侧 import 时靠这份声明过 NodeNext 的类型检查）。
 */

export interface CheckStaticInput {
  readonly specText: string;
  readonly argsText: string;
  readonly envelopeText: string;
  readonly adr0037Text: string;
  readonly implSources: readonly { readonly file: string; readonly text: string }[];
}

export interface CheckStaticResult {
  readonly failures: readonly string[];
  readonly warnings: readonly string[];
}

export function checkStatic(input: CheckStaticInput): CheckStaticResult;

export function selfTest(input: {
  readonly specText: string;
  readonly argsText: string;
  readonly envelopeText: string;
  readonly adr0037Text: string;
}): readonly string[];
