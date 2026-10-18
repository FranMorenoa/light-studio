/**
 * 信封与退出码（`skill-commands.md` §3.2 / §3.3 / §3.4）——纯函数，无 I/O。
 *
 * 这里钉的是「stdout 的唯一机器接口」：九个 errorKind、七值退出码、单行 JSON、
 * 结论 → 退出码。任何一条漂移，agent 的解析或重试逻辑就会错。
 */

import { describe, expect, it } from 'vitest';

import type { Diagnostic } from '../../../packages/core-schema/src/index.js';
import {
  ENVELOPE_SCHEMA_VERSION,
  ERROR_KINDS,
  EXIT_BY_ERROR_KIND,
  EXIT_OK,
  exitCodeForConclusions,
  failure,
  serializeEnvelope,
  success,
} from '../../../packages/skill-cli/src/envelope.js';
import type {
  EnvelopeConclusionSummary,
  ErrorKind,
  Failure,
  LockSnapshot,
} from '../../../packages/skill-cli/src/envelope.js';

const META = { command: 'session status', version: '0.1.0', durationMs: 7 } as const;

/** 合法的 26 位大写 ULID，用于会话锁快照。 */
const SESSION_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';

/** §3.4 表的九个键，按契约顺序抄一遍：这是期望值，不从实现导出。 */
const SPEC_ERROR_KINDS = [
  'usage',
  'precondition',
  'schema',
  'diagnostics',
  'readonly',
  'locked',
  'env',
  'internal',
  'version',
] as const;

/** §3.3 表的退出码，按 errorKind 抄一遍（独立于 `EXIT_BY_ERROR_KIND`）。 */
const SPEC_EXIT_BY_ERROR_KIND: Readonly<Record<ErrorKind, number>> = {
  usage: 2,
  precondition: 2,
  schema: 2,
  diagnostics: 1,
  readonly: 3,
  locked: 3,
  env: 4,
  internal: 5,
  version: 6,
};

/** warning 级诊断；`build.stale` 是 §5.2 里发布级 stale 会发的 code。 */
const WARNING: Diagnostic = {
  code: 'build.stale',
  severity: 'warning',
  params: { scopes: 'site', manifestPath: 'dist/zh/site-manifest.json' },
  target: { kind: 'artifact', id: 'site' },
};

const ERROR: Diagnostic = {
  code: 'build.stale',
  severity: 'error',
  params: { scopes: 'site', manifestPath: 'dist/zh/site-manifest.json' },
  target: { kind: 'artifact', id: 'site' },
};

/** §3.4：锁快照是 `.lock` 的原始记录，`mode` 缺省 `'process'`，**不含 `task`**。 */
const LOCK: LockSnapshot = {
  pid: 4242,
  host: 'DESKTOP-TEST',
  startedAt: '2026-10-18T09:00:00Z',
  appVersion: '0.1.0',
  mode: 'session',
  sessionId: SESSION_ID,
};

/** 九个 errorKind 各一份最小合法载荷（§3.4 的「附带字段」列）。 */
const FAILURE_INPUTS: Readonly<Record<ErrorKind, Failure>> = {
  usage: {
    errorKind: 'usage',
    usage: { arg: '--wait', expected: '整数 0–300', received: '-1' },
  },
  precondition: {
    errorKind: 'precondition',
    precondition: { reason: 'not-a-project', path: 'C:/work/proj' },
  },
  schema: {
    errorKind: 'schema',
    issues: [
      {
        path: 'site.locales',
        expected: 'array',
        received: 'null',
        sourceFile: 'project.json',
      },
    ],
  },
  diagnostics: { errorKind: 'diagnostics', diagnostics: [ERROR] },
  readonly: { errorKind: 'readonly', state: { readonly: true } },
  locked: { errorKind: 'locked', lock: LOCK, lockReadable: true },
  env: {
    errorKind: 'env',
    params: { reason: 'git-nonzero', exitCode: 128, stderrTail: 'fatal: not a git repository' },
  },
  internal: { errorKind: 'internal', params: { stage: 'dispatch.check' } },
  version: { errorKind: 'version', state: { found: 2, supported: 1 } },
};

/** 结论夹具：只关心 `level` / `verdict` / `diagnostics`（§3.3 只看前两个）。 */
function conclusion(
  level: string,
  verdict: EnvelopeConclusionSummary['verdict'],
  diagnostics: readonly Diagnostic[] = [],
): EnvelopeConclusionSummary {
  return { ruleId: 'CHK-12', level, verdict, diagnostics };
}

describe('§3.4 九个 errorKind / §3.3 退出码表', () => {
  it('ERROR_KINDS 恰好九个，顺序与契约表一致', () => {
    expect(ERROR_KINDS, '§3.4：九个失败通道').toHaveLength(9);
    expect([...ERROR_KINDS], '§3.4：顺序也是契约的一部分').toEqual([...SPEC_ERROR_KINDS]);
    expect(new Set(ERROR_KINDS).size, '§3.4：九个值互不重复').toBe(9);
  });

  it('EXIT_BY_ERROR_KIND 与 §3.3 逐项相等，且与 ERROR_KINDS 双向封闭', () => {
    const tableKinds = Object.keys(EXIT_BY_ERROR_KIND) as ErrorKind[];
    expect(tableKinds.length, '§9 断言 2：表里不能多出未声明的 errorKind').toBe(ERROR_KINDS.length);
    expect(new Set(tableKinds), '§3.3 / §3.4 双向闭合：表键集合 === ERROR_KINDS 集合').toEqual(
      new Set(ERROR_KINDS),
    );

    for (const kind of ERROR_KINDS) {
      // §3.3：九个 errorKind 都有退出码（缺一个就是脚本拿不到 $?）
      expect(tableKinds, `§3.3：${kind} 必须有退出码`).toContain(kind);
      expect(EXIT_BY_ERROR_KIND[kind], `§3.3：${kind} 的退出码`).toBe(
        SPEC_EXIT_BY_ERROR_KIND[kind],
      );
      // §3.3：七值固定
      expect([0, 1, 2, 3, 4, 5, 6], '§3.3：退出码只允许 0–6').toContain(EXIT_BY_ERROR_KIND[kind]);
    }
    for (const kind of tableKinds) {
      expect([...ERROR_KINDS], `§3.4：表里的 ${kind} 必须是声明的 errorKind`).toContain(kind);
    }
  });

  it('§3.3：成功退出码固定为 0', () => {
    expect(EXIT_OK, '§3.3：ok:true 恒为 0').toBe(0);
  });
});

describe('success（§3.2 第 3 条 / 第 4 条）', () => {
  it('ok:true、schemaVersion 1、cli.name=psb、exitCode 0，command 原样回显', () => {
    const envelope = success(META, { writable: true });

    expect(envelope.ok, '§3.2 第 3 条：成功信封 ok:true').toBe(true);
    expect(envelope.schemaVersion, '§3.2 第 6 条：信封 schemaVersion').toBe(
      ENVELOPE_SCHEMA_VERSION,
    );
    expect(envelope.schemaVersion, '§3.2：v1 就是 1').toBe(1);
    expect(envelope.cli, '§2：可执行名 psb').toEqual({ name: 'psb', version: '0.1.0' });
    expect(envelope.exitCode, '§3.3：成功只有 0').toBe(EXIT_OK);
    expect(envelope.exitCode).toBe(0);
    // §3.2 第 3 条：command 是信封顶层字段，必须回显本次命令
    expect(envelope.command).toBe('session status');
    expect(envelope.value, '§3.2 第 3 条：成功载荷在 value 里').toEqual({ writable: true });
    expect(
      envelope.durationMs,
      '§9 断言 5：verify 与 check 的 stdout 只差 command / durationMs',
    ).toBe(7);
  });
});

describe('failure（§3.3 / §3.4）', () => {
  it('usage：退出码 2、ok:false、载荷是 { arg, expected, received }、diagnostics 为空', () => {
    const envelope = failure(META, {
      errorKind: 'usage',
      usage: { arg: '--wait', expected: '整数 0–300', received: '-1' },
    });

    expect(envelope.ok, '§3.2 第 3 条：失败信封 ok:false').toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.exitCode, '§3.3：usage ⇒ 2').toBe(2);
    expect(envelope.diagnostics, '§3.4 / §3.2 第 5 条：usage 不带业务诊断').toEqual([]);
    expect(envelope, '§3.4：usage 的附带字段原样进信封').toMatchObject({
      usage: { arg: '--wait', expected: '整数 0–300', received: '-1' },
    });
    expect(envelope.command, '§3.2 第 3 条：失败信封也有 command').toBe('session status');
    expect(envelope.schemaVersion).toBe(1);
  });

  it('locked：退出码 3，lock 是原始记录快照（mode / sessionId 保留）', () => {
    const envelope = failure(META, { errorKind: 'locked', lock: LOCK, lockReadable: true });

    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode, '§3.3：locked ⇒ 3').toBe(3);
    expect(envelope.diagnostics).toEqual([]);
    expect(envelope, '§3.4 / §3.5：快照字段一个不少').toMatchObject({
      errorKind: 'locked',
      lock: {
        pid: 4242,
        host: 'DESKTOP-TEST',
        startedAt: '2026-10-18T09:00:00Z',
        appVersion: '0.1.0',
        mode: 'session',
        sessionId: SESSION_ID,
      },
    });
  });

  it('version：退出码 6，state 是 { found, supported }', () => {
    const envelope = failure(META, { errorKind: 'version', state: { found: 2, supported: 1 } });

    expect(envelope.exitCode, '§3.3：version ⇒ 6').toBe(6);
    expect(envelope).toMatchObject({
      errorKind: 'version',
      state: { found: 2, supported: 1 },
    });
  });

  it('diagnostics：阻塞结论进顶层 diagnostics[]，退出码 1', () => {
    const envelope = failure(META, { errorKind: 'diagnostics', diagnostics: [ERROR] });

    expect(envelope.exitCode, '§3.3：diagnostics ⇒ 1').toBe(1);
    expect(envelope.diagnostics, '§3.4：顶层只放导致失败的诊断').toHaveLength(1);
    expect(envelope.diagnostics[0], '§3.4：诊断原样透传，不拼句子').toBe(ERROR);
  });

  it('九个 errorKind 的退出码全部由表查出，调用方不参与', () => {
    for (const kind of ERROR_KINDS) {
      const envelope = failure(META, FAILURE_INPUTS[kind]);
      expect(envelope.ok, `§3.3：${kind} 是失败`).toBe(false);
      expect(envelope.errorKind).toBe(kind);
      // §3.2 第 4 条 / §3.3：exitCode 只能来自 EXIT_BY_ERROR_KIND
      expect(envelope.exitCode, `§3.3：${kind} 的退出码`).toBe(SPEC_EXIT_BY_ERROR_KIND[kind]);
      expect(envelope.exitCode).toBe(EXIT_BY_ERROR_KIND[kind]);
      expect(envelope.schemaVersion).toBe(1);
      expect(envelope.command).toBe('session status');
    }
  });

  it('§3.4：只有 business 失败带 diagnostics，其余八个默认空数组', () => {
    for (const kind of ERROR_KINDS) {
      const envelope = failure(META, FAILURE_INPUTS[kind]);
      if (kind === 'diagnostics') {
        expect(envelope.diagnostics.length, '§3.4：diagnostics 失败必须有内容').toBe(1);
        continue;
      }
      expect(envelope.diagnostics, `§3.4：${kind} 的顶层 diagnostics 默认 []`).toEqual([]);
    }
  });
});

describe('exitCodeForConclusions（§3.3：由结论决定，不由 severity 决定）', () => {
  it('空结论 → 0', () => {
    expect(exitCodeForConclusions([])).toBe(0);
  });

  it('任一 verdict:fail → 1（不管在哪一级）', () => {
    expect(exitCodeForConclusions([conclusion('save', 'pass'), conclusion('source', 'fail')])).toBe(
      1,
    );
    expect(exitCodeForConclusions([conclusion('relation', 'fail')])).toBe(1);
  });

  it('发布级 stale → 1（dist 缺失时 CHK-12 就是这种结论）', () => {
    expect(exitCodeForConclusions([conclusion('publish', 'stale')])).toBe(1);
  });

  it('非发布级 stale → 0（stale 不得折叠成 fail）', () => {
    expect(exitCodeForConclusions([conclusion('save', 'stale')])).toBe(0);
    expect(
      exitCodeForConclusions([conclusion('relation', 'stale'), conclusion('source', 'stale')]),
    ).toBe(0);
  });

  it('发布级 unknown → 0（unknown 也不得折叠成 fail）', () => {
    expect(exitCodeForConclusions([conclusion('publish', 'unknown')])).toBe(0);
  });

  it('只有 warning 诊断、没有 fail 结论 → 0（severity 永不改退出码）', () => {
    const conclusions = [
      conclusion('save', 'pass', [WARNING]),
      conclusion('publish', 'pass', [WARNING]),
    ];
    expect(exitCodeForConclusions(conclusions), '§3.3：有告警 ≠ 命令失败').toBe(0);
  });
});

describe('serializeEnvelope（§3.2 第 1 条 / 第 4 条）', () => {
  it('恰好一个 JSON 对象、单行紧凑、以单个 LF 结尾，exitCode 与信封一致', () => {
    const envelope = success(META, { writable: true });
    const text = serializeEnvelope(envelope);

    // §3.2：单行 + 恰好一个行尾 LF
    expect(text.split('\n'), '§3.2：stdout 只有一个对象一行，末尾恰一个 LF').toHaveLength(2);
    expect(text.split('\n')[1], '§3.2：LF 之后没有第二个对象').toBe('');
    expect(text.startsWith('{'), '§3.2：以 JSON 对象开头，无 BOM、无前缀').toBe(true);
    expect(text, '§3.2：UTF-8 无 BOM').not.toContain('\uFEFF');
    expect(text, '§3.2：不允许 CRLF').not.toContain('\r');
    expect(text.endsWith('\n'), '§3.2：以 LF 结尾').toBe(true);
    expect(text.slice(0, -1), '§3.2：内部不得再有换行').not.toContain('\n');

    const parsed = JSON.parse(text) as { exitCode: number; ok: boolean; schemaVersion: number };
    expect(parsed, '§3.2：JSON.parse 往返等价').toEqual(envelope);
    expect(parsed.ok).toBe(true);
    expect(parsed.schemaVersion).toBe(1);
    // §3.2 第 4 条：exitCode 字段必须等于进程退出码，也就等于信封的 exitCode
    expect(parsed.exitCode, '§3.2 第 4 条：exitCode 字段与信封一致').toBe(envelope.exitCode);
    expect(parsed.exitCode).toBe(0);
  });

  it('失败信封同样单行，且 exitCode 与 §3.3 表一致', () => {
    const envelope = failure(META, FAILURE_INPUTS.usage);
    const text = serializeEnvelope(envelope);

    expect(text.split('\n')).toHaveLength(2);
    expect(text.endsWith('\n')).toBe(true);

    const parsed = JSON.parse(text) as { exitCode: number; ok: boolean; errorKind: string };
    expect(parsed, '§3.2：失败信封也是单行 JSON').toEqual(envelope);
    expect(parsed.ok).toBe(false);
    expect(parsed.errorKind).toBe('usage');
    expect(parsed.exitCode, '§3.2 第 4 条 / §3.3：usage ⇒ 2').toBe(2);
  });
});
