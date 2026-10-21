/**
 * 提交信息格式（skill-commands.md §7）——纯函数，无 I/O。
 *
 * 重点验两件事：**同一份输入逐字节相同**（§9 断言 6 的前提）、**没有时间戳/随机串**。
 */

import { describe, expect, it } from 'vitest';

import {
  assertCommitMessage,
  formatCommitMessage,
  GitServiceError,
} from '../../../packages/git-service/src/index.js';

/** 断言抛出的是 `invalid-message` 的 GitServiceError（其余错误类型都算失败）。 */
function expectInvalidMessage(run: () => unknown): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(GitServiceError);
    expect((error as GitServiceError).reason).toBe('invalid-message');
    return;
  }
  throw new Error('预期抛出 GitServiceError(invalid-message)，但没有抛');
}

describe('formatCommitMessage', () => {
  it('subject 是 `psb <command>: <summary>`，正文是 `- k: v` 且先空一行', () => {
    const message = formatCommitMessage({
      command: 'init',
      summary: '初始化项目',
      details: { works: 3, pages: 5 },
    });

    expect(message).toBe('psb init: 初始化项目\n\n- pages: 5\n- works: 3');
  });

  it('正文键按码元序排序：与调用方传参顺序无关（决定 §9 断言 6 能不能比对）', () => {
    const forward = formatCommitMessage({
      command: 'build',
      summary: '生成站点',
      details: { locale: 'zh', scope: 'site', pages: 2 },
    });
    const reversed = formatCommitMessage({
      command: 'build',
      summary: '生成站点',
      details: { pages: 2, scope: 'site', locale: 'zh' },
    });

    expect(forward).toBe(reversed);
    expect(forward).toBe('psb build: 生成站点\n\n- locale: zh\n- pages: 2\n- scope: site');
  });

  it('没有正文时只有一行 subject，末尾不带换行', () => {
    const message = formatCommitMessage({ command: 'publish', summary: '发布' });
    expect(message).toBe('psb publish: 发布');
    expect(message.endsWith('\n')).toBe(false);
  });

  it('摘要两端空白被剪掉', () => {
    expect(formatCommitMessage({ command: 'init', summary: '  初始化  ' })).toBe(
      'psb init: 初始化',
    );
  });

  it('摘要为空 → invalid-message', () => {
    expectInvalidMessage(() => formatCommitMessage({ command: 'init', summary: '   ' }));
  });

  it('命令名不合法（大写/中文/空串/双空格/标点）→ invalid-message', () => {
    // 多词命令（`content work delete`）自 ADR-0038 §2.3 起是合法形态；这里只拦
    // 契约真正排除的：大小写不符、非 ASCII、空串、连续空格、标点。
    for (const command of ['Init', '初始化', '', 'content  work delete', 'content work delete!']) {
      expectInvalidMessage(() => formatCommitMessage({ command, summary: 'x' }));
    }
  });

  it('多词命令名合法：提交标题 `psb content work delete: <标题>`（ADR-0038 §2.3）', () => {
    const message = formatCommitMessage({ command: 'content work delete', summary: '晨光' });
    expect(message).toBe('psb content work delete: 晨光');
    expect(() => assertCommitMessage(message)).not.toThrow();
  });

  it('摘要里含时间戳 → invalid-message（§7 明令禁止）', () => {
    expectInvalidMessage(() =>
      formatCommitMessage({ command: 'build', summary: '构建于 2026-10-18T09:30' }),
    );
    expectInvalidMessage(() =>
      formatCommitMessage({ command: 'build', summary: '构建于 2026/10/18 09:30:00' }),
    );
  });

  it('正文值里含 UUID → invalid-message', () => {
    expectInvalidMessage(() =>
      formatCommitMessage({
        command: 'init',
        summary: '初始化',
        details: { lock: '9f1c2b7a-3d4e-4f5a-8b6c-7d8e9f0a1b2c' },
      }),
    );
  });

  it('正文值里含 64 位内容摘要 → 允许（由内容决定，可复现，不是随机串）', () => {
    const digest = 'a'.repeat(64);
    expect(
      formatCommitMessage({ command: 'build', summary: 'x', details: { inputDigest: digest } }),
    ).toBe(`psb build: x\n\n- inputDigest: ${digest}`);
  });
});

describe('assertCommitMessage', () => {
  it('接受 formatCommitMessage 的产物（生成与校验同一套规矩）', () => {
    const message = formatCommitMessage({
      command: 'init',
      summary: '初始化项目',
      details: { works: 3 },
    });
    expect(() => assertCommitMessage(message)).not.toThrow();
  });

  it('接受只有 subject 的信息', () => {
    expect(() => assertCommitMessage('psb publish: 发布')).not.toThrow();
  });

  it('拒绝缺 `psb ` 前缀的 subject', () => {
    expectInvalidMessage(() => assertCommitMessage('init: 初始化'));
    expectInvalidMessage(() => assertCommitMessage('psb : 缺命令名'));
    expectInvalidMessage(() => assertCommitMessage('psb init:'));
  });

  it('拒绝正文行不是 `- k: v` 的信息', () => {
    expectInvalidMessage(() => assertCommitMessage('psb init: 初始化\n\nworks: 3'));
    expectInvalidMessage(() => assertCommitMessage('psb init: 初始化\n随便一行'));
  });

  it('拒绝连续空行（不能让正文结构含混）', () => {
    expectInvalidMessage(() => assertCommitMessage('psb init: 初始化\n\n- works: 3\n\n- pages: 5'));
  });

  it('兼容 CRLF：先归一化成 LF 再判', () => {
    expect(() => assertCommitMessage('psb init: 初始化\r\n\r\n- works: 3')).not.toThrow();
  });
});
