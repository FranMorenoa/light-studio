/**
 * e2e 夹具准备（Wave 3 S1）。
 *
 * 由 `playwright.config.ts` 的第一个 webServer 命令调用（`node prepare-project.mjs && node serve.mjs`），
 * 不放在配置顶层：Playwright 的 worker 也会求值配置模块，删目录会和正在运行的服务抢文件
 * （实测会把服务刚写下的 `.studio/session.json` 删掉，测试读令牌时 ENOENT）。
 *
 * 做的事：`tests/fixtures/typical` → `tests/.tmp/e2e-studio`，然后 `git init` + 一次提交
 * （Studio 的 state 需要仓库；`.studio/` 由服务自己创建，本脚本不碰）。
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const PROJECT_DIR = join(REPO_ROOT, 'tests', '.tmp', 'e2e-studio');

rmSync(PROJECT_DIR, { recursive: true, force: true });
mkdirSync(dirname(PROJECT_DIR), { recursive: true });
cpSync(join(REPO_ROOT, 'tests', 'fixtures', 'typical'), PROJECT_DIR, { recursive: true });

const git = (args) => {
  execFileSync('git', args, { cwd: PROJECT_DIR, stdio: 'ignore' });
};
const identity = ['-c', 'user.name=e2e', '-c', 'user.email=e2e@example.invalid'];
git(['init', '-q']);
git([...identity, 'add', '-A']);
git([...identity, 'commit', '-q', '-m', 'fixture']);

process.stdout.write(`e2e 夹具已就绪：${PROJECT_DIR}\n`);
