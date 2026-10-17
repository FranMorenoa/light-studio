/**
 * 文档门禁的负例自测（B10）：证明 pnpm docs:check 真的会失败。
 *
 * 做法：在临时目录里造一个最小仓形样本，逐条把规则踩红，断言退出码与报错文案。
 * 跟着每次 pnpm test / CI 跑，不靠人记得手动验。
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const scriptPath = path.join(repoRoot, 'scripts', 'check-agent-docs.mjs');

const BASE_FILES: Record<string, string> = {
  'AGENTS.md': [
    '# AGENTS.md',
    '',
    '入口文档：docs/README.md',
    '',
    '唯一必跑命令：pnpm check',
    '',
    '运行时：Node 24.11.1',
    '',
  ].join('\n'),
  'docs/README.md': ['# docs', '', '- [路线图](ROADMAP.md)', ''].join('\n'),
  'docs/ROADMAP.md': ['# ROADMAP', '', '回到 [README](README.md)。', ''].join('\n'),
  'package.json': `${JSON.stringify(
    {
      name: 'docs-gate-fixture',
      private: true,
      type: 'module',
      engines: { node: '>=24.11.0 <25' },
      packageManager: 'pnpm@12.14.0',
      scripts: { check: 'node -e ""' },
    },
    null,
    2,
  )}\n`,
  '.node-version': '24.11.1\n',
};

async function writeFixture(root: string, files: Record<string, string>): Promise<void> {
  const merged = { ...BASE_FILES, ...files };
  for (const [relative, content] of Object.entries(merged)) {
    const file = path.join(root, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
}

interface RunResult {
  code: number;
  output: string;
}

function runDocsGate(root: string): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [scriptPath, '--root', root],
      { cwd: repoRoot, windowsHide: true },
      (error, stdout, stderr) => {
        const output = `${String(stdout)}\n${String(stderr)}`.trim();
        if (error && typeof error.code !== 'number') {
          reject(new Error(`文档门禁没能跑起来：${String(error.message)}\n${output}`));
          return;
        }
        resolve({ code: error ? Number(error.code) : 0, output });
      },
    );
  });
}

describe('pnpm docs:check 的负例自测', () => {
  let base: string;
  const dirs: string[] = [];

  beforeAll(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'psb-docs-gate-'));
  });

  afterAll(async () => {
    for (const dir of dirs.reverse()) {
      await rm(dir, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  });

  async function fixture(files: Record<string, string> = {}): Promise<string> {
    const dir = await mkdtemp(path.join(base, 'fixture-'));
    dirs.push(dir);
    await writeFixture(dir, files);
    return dir;
  }

  it('干净样本必须通过（否则下面的失败可能是脚本坏了，而不是规则生效）', async () => {
    const result = await runDocsGate(await fixture());
    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('规则 1');
    expect(result.output).toContain('规则 8');
  });

  it('断链时规则 1 必须失败，并且首条错误是一句能读懂的话', async () => {
    const result = await runDocsGate(
      await fixture({
        'docs/broken.md': '# 断链\n\n[缺的](不存在.md)\n',
      }),
    );
    expect(result.code, result.output).toBe(1);
    expect(result.output).toMatch(
      /✗ 规则 1｜docs\/broken\.md 里的链接 不存在\.md 指向不存在的 [^\n]+。/u,
    );
  });

  it('AGENTS.md 提到不存在的路径时规则 2 必须失败', async () => {
    const result = await runDocsGate(
      await fixture({
        'AGENTS.md': '# AGENTS.md\n\n规范在 docs/MISSING.md。\n',
      }),
    );
    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain('规则 2');
    expect(result.output).toContain('docs/MISSING.md');
  });

  it('docs/ 下出现白名单外的子目录时规则 5 必须失败', async () => {
    const result = await runDocsGate(
      await fixture({
        'docs/notes/extra.md': '# 白名单外\n',
      }),
    );
    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain('规则 5');
    expect(result.output).toContain('docs/notes/');
  });

  it('AGENTS.md 写了不存在的 pnpm 脚本时规则 8 必须失败', async () => {
    const result = await runDocsGate(
      await fixture({
        'AGENTS.md': '# AGENTS.md\n\n跑 pnpm ghost 就行。\n',
      }),
    );
    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain('规则 8');
    expect(result.output).toContain('ghost');
  });

  it('AGENTS.md 的 Node 版本与 .node-version 不一致时规则 8 必须失败', async () => {
    const result = await runDocsGate(
      await fixture({
        'AGENTS.md': '# AGENTS.md\n\n运行时：Node 24.11.1\n',
        '.node-version': '24.10.0\n',
      }),
    );
    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain('规则 8');
    expect(result.output).toContain('24.10.0');
  });

  it('--root 指向不存在的目录时按用法错误退出', async () => {
    const result = await runDocsGate(path.join(base, 'not-there'));
    expect(result.code, result.output).toBe(2);
  });
});
