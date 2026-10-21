/**
 * 触发测试层（规划清单 §5.1 第三层）的守门用例。
 *
 * 触发测试要用真实编码智能体跑：不确定、花钱、慢，所以单列 `pnpm test:trigger`，
 * **不进 `pnpm check`**。这里钉住四件事：
 * 1. `pnpm test:trigger` 的场景定义自检通过（12 条场景、16 张卡、7 对撞车，引用的
 *    卡名与命令名都真实存在）；
 * 2. 输出明说「真实触发测试没有运行」——这个命令的 0 不许被读成触发测试跑过了；
 * 3. `package.json` 里 test:trigger 存在，但 **check 链不含它**（文档门禁规则 9 的
 *    双保险，两边各自独立成立）；
 * 4. `--list` 能把 12 条场景列出来（发版前人工执行时的清单来源）。
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const scriptPath = path.join(repoRoot, 'scripts', 'trigger-scenarios.mjs');

interface RunResult {
  code: number;
  output: string;
}

function runScript(args: string[]): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [scriptPath, ...args],
      { cwd: repoRoot, windowsHide: true },
      (error, stdout, stderr) => {
        const output = `${String(stdout)}\n${String(stderr)}`.trim();
        if (error && typeof error.code !== 'number') {
          reject(new Error(`触发场景脚本没能跑起来：${String(error.message)}\n${output}`));
          return;
        }
        resolve({ code: error ? Number(error.code) : 0, output });
      },
    );
  });
}

describe('pnpm test:trigger（触发测试层骨架）', () => {
  it('场景定义自检通过：12 条场景覆盖 16 张卡、7 对撞车', async () => {
    const result = await runScript([]);
    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('12 条场景覆盖 16 张卡、7 对撞车');
  });

  it('输出必须明说执行器未接线、真实触发测试没有运行', async () => {
    const result = await runScript([]);
    expect(result.output).toContain('执行器未接线');
    expect(result.output).toContain('没有运行');
  });

  it('--list 列出全部 12 条场景（T-01 到 T-12）', async () => {
    const result = await runScript(['--list']);
    expect(result.code, result.output).toBe(0);
    for (let index = 1; index <= 12; index += 1) {
      expect(result.output).toContain(`T-${String(index).padStart(2, '0')}`);
    }
  });

  it('package.json：test:trigger 存在，且 check 链不含它', async () => {
    const manifest = JSON.parse(await readFile(path.join(repoRoot, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(manifest.scripts['test:trigger']).toBeDefined();
    expect(manifest.scripts.check ?? '').not.toContain('test:trigger');
  });
});
