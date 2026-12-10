/**
 * W16 S7 P3 迁移恢复入口的界面实跑（ADR-0079 / Q07-A）。
 *
 * 用真实界面（根配置的 Vite + Studio API webServer）点击走完整循环：
 * 检测（只读 inspect）→ 第三种编辑阻断 → 处理后显式确认恢复 → 专属历史
 * 失败（身份缺失）→ 配置身份后重试成功。共享夹具是根配置准备的
 * `tests/.tmp/e2e-studio`（v1 典型项目 + git init，但仓库**没有**持久身份——
 * prepare-project.mjs 用 `-c` 一次性身份提交，正好构成「专属提交身份缺失」
 * 的真实失败现场）。
 *
 * 断言都是黑盒：界面 DOM、HTTP 信封与磁盘字节 / git 历史本身；不 mock 任何
 * 产品模块。单独运行：`pnpm exec playwright test tests/e2e/migration-recovery-ui.spec.ts`。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { TEST_PORTS } from '../ports.js';

const PROJECT_DIR = join(process.cwd(), 'tests', '.tmp', 'e2e-studio');
const API_BASE = `http://127.0.0.1:${String(TEST_PORTS.e2eApi)}`;
const PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DP001';

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: PROJECT_DIR, encoding: 'utf8' });
}

async function api(path: string, body: unknown): Promise<Record<string, unknown>> {
  const session = JSON.parse(
    await readFile(join(PROJECT_DIR, '.studio', 'session.json'), 'utf8'),
  ) as { token: string };
  const response = await fetch(new URL(path, API_BASE), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-psb-token': session.token },
    body: JSON.stringify(body),
  });
  return (await response.json()) as Record<string, unknown>;
}

async function openStudio(page: Page): Promise<void> {
  const session = JSON.parse(
    await readFile(join(PROJECT_DIR, '.studio', 'session.json'), 'utf8'),
  ) as { token: string };
  await page.addInitScript((token) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, session.token);
  await page.goto('/#/settings');
  await expect(page.locator('main')).toBeVisible();
}

/** 恢复区里按迁移 id 找条目容器（条目 div 带 data-migration-id）。 */
function recoveryEntry(page: Page, migrationId: string) {
  return page.locator(`div[data-migration-id="${migrationId}"]`);
}

async function stageInterruptedScene(
  id: string,
  projectV1: string,
  pageV1: string,
  options: { thirdPartyProject?: string } = {},
): Promise<void> {
  const txn = join(PROJECT_DIR, '.txn', id);
  await mkdir(join(txn, 'preimage', 'content', 'pages'), { recursive: true });
  await writeFile(join(txn, 'preimage', 'project.json'), projectV1, 'utf8');
  await writeFile(join(txn, 'preimage', 'content', 'pages', `${PAGE_ID}.md`), pageV1, 'utf8');
  await writeFile(
    join(txn, 'manifest.json'),
    `${JSON.stringify({
      schemaVersion: 1,
      migrationId: id,
      status: 'writing',
      files: [
        {
          relativePath: 'project.json',
          sourceSha256: sha256(projectV1),
          nextSha256: sha256(`${projectV1}next`),
          preimagePath: 'preimage/project.json',
        },
        {
          relativePath: `content/pages/${PAGE_ID}.md`,
          sourceSha256: sha256(pageV1),
          nextSha256: sha256(`${pageV1}next`),
          preimagePath: `preimage/content/pages/${PAGE_ID}.md`,
        },
      ],
    })}\n`,
    'utf8',
  );
  if (options.thirdPartyProject !== undefined) {
    await writeFile(join(PROJECT_DIR, 'project.json'), options.thirdPartyProject, 'utf8');
  }
}

test('recovery loop: detect → third-party block → fix → explicit recover → history retry', async ({
  page,
}) => {
  test.setTimeout(240_000);

  const projectV1 = await readFile(join(PROJECT_DIR, 'project.json'), 'utf8');
  const pageV1 = await readFile(join(PROJECT_DIR, 'content', 'pages', `${PAGE_ID}.md`), 'utf8');

  await openStudio(page);

  // —— 场景 1：未完成迁移（真实指纹、磁盘仍是 v1）→ 检测 → 显式确认恢复 ——
  const interruptedId = 'e2e-interrupted-scene';
  await stageInterruptedScene(interruptedId, projectV1, pageV1);

  // 界面只在挂载时检测一次：重载触发 inspect。
  await page.reload();
  await expect(page.getByRole('group', { name: '检测到未收尾的迁移现场' })).toBeVisible();
  const entry = recoveryEntry(page, interruptedId);
  await expect(entry.getByRole('button', { name: '确认恢复' })).toBeVisible();

  const diskBefore = await readFile(join(PROJECT_DIR, 'project.json'), 'utf8');
  await entry.getByRole('button', { name: '确认恢复' }).click();
  // 恢复完成：现场收尾（settled）后从恢复区消失。
  await expect(recoveryEntry(page, interruptedId)).toHaveCount(0);
  // 盘面字节未变（恢复把同一段 v1 字节原样写回）。
  expect(await readFile(join(PROJECT_DIR, 'project.json'), 'utf8')).toBe(diskBefore);

  // —— 场景 2：第三种编辑 → 阻断并列出冲突文件，处理后检查→确认恢复 ——
  const thirdId = 'e2e-third-party-scene';
  // 第三种编辑是「合法 JSON 但内容不同」：站点名被外部改过（非法 JSON 会让项目打不开）。
  const parsedV1 = JSON.parse(projectV1) as { site: Record<string, unknown> };
  const thirdParty = `${JSON.stringify({
    ...parsedV1,
    site: { ...parsedV1.site, name: '外部改过的站点名' },
  })}\n`;
  await stageInterruptedScene(thirdId, projectV1, pageV1, { thirdPartyProject: thirdParty });

  await page.reload();
  await expect(page.getByRole('group', { name: '检测到未收尾的迁移现场' })).toBeVisible();
  const thirdEntry = recoveryEntry(page, thirdId);
  await expect(thirdEntry).toContainText('project.json');
  // 有冲突时不得出现恢复按钮（阻断优先于动作）。
  await expect(thirdEntry.getByRole('button', { name: '确认恢复' })).toHaveCount(0);

  // 用户处理后（把冲突文件改回迁移前字节），点「检查恢复点」→ 恢复按钮出现。
  await writeFile(join(PROJECT_DIR, 'project.json'), projectV1, 'utf8');
  await page.getByRole('button', { name: '检查恢复点' }).click();
  await expect(thirdEntry.getByRole('button', { name: '确认恢复' })).toBeVisible();
  await thirdEntry.getByRole('button', { name: '确认恢复' }).click();
  await expect(recoveryEntry(page, thirdId)).toHaveCount(0);
  expect(await readFile(join(PROJECT_DIR, 'project.json'), 'utf8')).toBe(projectV1);

  // —— 场景 3：迁移成功但专属提交身份缺失 → 配置身份后重试成功 ——
  // 夹具仓可能继承全局身份；先把仓库本地身份设为空（用户侧动作），让专属提交
  // 真实地走到「身份缺失」失败，再由用户配置后重试。
  execFileSync('git', ['config', 'user.name', ''], { cwd: PROJECT_DIR, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', ''], { cwd: PROJECT_DIR, stdio: 'ignore' });
  const planned = await api('/api/migration/plan', {});
  expect(planned['ok']).toBe(true);
  const planValue = planned['value'] as { planId: string };
  const applied = await api('/api/migration/apply', {
    planId: planValue.planId,
    confirm: true,
    allowLegacyStyleFamily: true,
  });
  expect(applied['ok']).toBe(true);
  const appliedValue = applied['value'] as {
    migrationId: string;
    history: { status: string; reason: string };
  };
  expect(appliedValue.history).toMatchObject({ status: 'pending', reason: 'identity-missing' });

  await page.reload();
  const historyEntry = recoveryEntry(page, appliedValue.migrationId);
  await expect(historyEntry).toContainText('迁移已完成，但专属 Git 提交尚未生成');
  await expect(historyEntry.getByRole('button', { name: '重试 Git 记录' })).toBeVisible();
  void 0;

  // 用户配置身份（写进仓库本地配置；这是用户的动作，不是产品的）。
  execFileSync('git', ['config', 'user.name', 'e2e'], { cwd: PROJECT_DIR, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'e2e@example.invalid'], {
    cwd: PROJECT_DIR,
    stdio: 'ignore',
  });

  await historyEntry.getByRole('button', { name: '重试 Git 记录' }).click();
  await expect(recoveryEntry(page, appliedValue.migrationId)).toHaveCount(0);

  // 真实提交对象：HEAD 是迁移专属提交，信息不含迁移 id，历史恰一个迁移提交。
  const log = git(['log', '--format=%s']);
  expect(log).toContain('psb migrate: v1 -> v2');
  expect(log).not.toContain(appliedValue.migrationId);
  const count = git(['rev-list', '--count', 'HEAD']);
  expect(count.trim()).toBe('2'); // fixture + 迁移提交（无其他提交）
  const headBlob = git(['show', 'HEAD:project.json']);
  expect(headBlob).toBe(await readFile(join(PROJECT_DIR, 'project.json'), 'utf8'));
});

test.afterAll(async () => {
  // 同轮后续 spec（如 studio-smoke）共享同一个 `tests/.tmp/e2e-studio` 服务进程：
  // 保留 `.studio/`（避免删掉正在运行服务的 session.json），将项目内容原地还原为 v1 typical 夹具。
  const entries = await readdir(PROJECT_DIR);
  await Promise.all(
    entries
      .filter((name) => name !== '.studio')
      .map((name) => rm(join(PROJECT_DIR, name), { recursive: true, force: true })),
  );
  await cp(join(process.cwd(), 'tests', 'fixtures', 'typical'), PROJECT_DIR, { recursive: true });
  const identity = ['-c', 'user.name=e2e', '-c', 'user.email=e2e@example.invalid'];
  git(['init', '-q']);
  git([...identity, 'add', '-A']);
  git([...identity, 'commit', '-q', '-m', 'fixture']);
});
