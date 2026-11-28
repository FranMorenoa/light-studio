/**
 * W16 S7 P3「发布入口失败分层与会话锁回归」——Studio 侧（真实 `createStudioServer`
 * + 回环 HTTP + SSE，对账表 S27-BJ / S27-IS / S27-V2 / S27-FV 的实跑补证）。
 *
 * 全部走真实入口与真实临时夹具，**零产品模块 mock**（沿用 helpers 既有的
 * `now` / `newId` 注入与回环 HTTP 脚手架）。覆盖四类盘面在 `POST /api/publish`
 * 上的两个失败信封层，并精确区分：
 *
 * 1. **HTTP 层立即失败**（对账表 S27-BJ / S27-IS）：`startPublish` 锁外 `readProject`
 *    抛 `ProjectFileError` → `handleRequest` 兜底信封 `internal(stage=http)`，
 *    HTTP 200、无 taskId、无任务提交；
 * 2. **任务信封失败**（对账表 S27-V2 / S27-FV）：锁外 `readProject` 走 Result
 *    `ok:false`（不抛）→ 202 + taskId → 任务内 `runPublish` 的版本门 →
 *    `task.done ok:false errorKind:'version'`。两层**不合并**。
 *
 * 打开时序（精确说明，不泛化）：
 * - 合法 v2 在 open **之前**写盘（`writeProjectV2` 真实校验 + `readProjectDocument`
 *   复核），open 真实可达后再发布；
 * - 坏 JSON / 形状非法 / 未来版本走「**先合法打开 v1，再外部改盘**」，时点在用例内注明；
 *   未来版本另附「先改盘再 open」对照例——`loadStudioLayers` 的 open 门
 *   （`readProjectDocument`）在前，未来版本**不可打开**，未经打开的 publish 是
 *   `not-a-project`。两个时序分列，不用 open 失败代替 publish 实测。
 *
 * 证据边界：不 spawn OS 进程、不声称 OS 退出码；SSE「未发事件」的观察是**有限窗口**
 * （约 400ms，断言处注明）；五轴快照在服务启动 + open 之后、发布调用之前取基线，
 * 文件字节与**目录集合同账**（目录项含空目录入差分，空目录新增 / 删除均可检出，
 * 文件↔目录类型翻转报 changed；服务自身启动时写 `.studio/session.json` 属启动痕迹，
 * 在基线两侧同现，不在发布调用的对账内）；不泛化合法 v2 的 UI 可达性，
 * 不裁决 v1/v2 发布政策。
 */

import { createHash } from 'node:crypto';
import { cp, readdir, writeFile } from 'node:fs/promises';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createStudioServer, type StudioServer } from '../../../../apps/studio/src/server/index.js';
import { readProjectDocument, writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { assertNoGitAncestor } from '../../../support/scene.js';
import {
  api,
  BUILTIN_TEMPLATES,
  FIXED_NOW,
  freshDir,
  SseReader,
  stopServer,
  TYPICAL_FIXTURE,
} from './helpers.js';

/**
 * 目录项哨兵：快照里目录条目的值（sha256 是十六进制串，不会与它相撞）。
 *
 * 目录集合与文件集合同入一账：空目录的新增 / 删除没有文件字节，若只登记文件就检不出
 * （主对话验收 R1 负向探针已证）。路径是稳定 POSIX 相对路径，根本身（''）不登记。
 */
const DIR_ENTRY = '\u0000dir';

/**
 * 夹具就绪 → 相对 POSIX 路径 → 内容 sha256（文件）或目录哨兵（目录，含空目录）
 * 的全量快照（五轴基线，发布调用前取；目录集合一并入账）。
 */
function snapshot(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      const rel = relative(dir, path).split(sep).join('/');
      if (entry.isDirectory()) {
        files.set(rel, DIR_ENTRY);
        walk(path);
        continue;
      }
      files.set(rel, createHash('sha256').update(readFileSync(path)).digest('hex'));
    }
  };
  walk(dir);
  return files;
}

function diffOf(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): { readonly added: string[]; readonly changed: string[]; readonly removed: string[] } {
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const [path, hash] of after) {
    const old = before.get(path);
    if (old === undefined) added.push(path);
    else if (old !== hash) changed.push(path);
  }
  for (const path of before.keys()) {
    if (!after.has(path)) removed.push(path);
  }
  return {
    added: [...added].sort(),
    changed: [...changed].sort(),
    removed: [...removed].sort(),
  };
}

/** 拒绝例共用的五轴断言：源与目录集合逐字节不变（含空目录）、无产物、无 Git、锁轴零写。 */
function expectRejectedAxes(
  dir: string,
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): void {
  const diff = diffOf(before, after);
  expect(diff.added, '发布调用不得新增任何文件或目录（含 .lock / dist / .git）').toEqual([]);
  expect(diff.changed, '源文件轴不允许任何字节或文件↔目录类型变化').toEqual([]);
  expect(diff.removed, '不允许删除任何既有文件或目录（含空目录）').toEqual([]);
  expect(existsSync(join(dir, 'dist')), '产物轴：dist 不被创建').toBe(false);
  expect(existsSync(join(dir, '.lock')), '锁轴：锁未被取').toBe(false);
  expect(existsSync(join(dir, '.git')), 'Git 轴：不访问仓库真实 Git').toBe(false);
}

/** 复制 typical 夹具到独立临时根（逐项复制避免 fs.cp 套一层目录，同 helpers 惯例）。 */
async function copyTypical(name: string): Promise<string> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  return root;
}

/** 真实服务（固定时钟 / ULID，后台派生关闭保确定性）。 */
async function startServer(root: string): Promise<StudioServer> {
  let counter = 0;
  return createStudioServer({
    root,
    appVersion: '0.0.0-test',
    builtinTemplatesDir: BUILTIN_TEMPLATES,
    backgroundDerivation: false,
    now: () => FIXED_NOW,
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9DT${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
  });
}

/** 合法 v2 文档：真实 v2 writer 落盘 + `readProjectDocument` 复核 `kind:'v2'`。 */
async function writeLegalV2(root: string): Promise<void> {
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name: 'site',
      author: 'author',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'a'.repeat(64) },
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    navigation: [],
    settings: { params: { enabled: true } },
    addresses: {},
  });
  const document = await readProjectDocument(root);
  expect(document.ok, '夹具必须是真实可读的合法 v2').toBe(true);
  if (document.ok) {
    expect(document.value.kind).toBe('v2');
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface PublishEnvelope {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly params?: { readonly stage?: string };
  readonly precondition?: { readonly reason: string };
  readonly value?: { readonly taskId?: string };
}

describe('POST /api/publish：合法 v2 / 未来版本 → 202 接受 + task.done(version)', () => {
  it('S-ST-V2 合法 v2（先写盘后打开）：202 + taskId → task.done ok:false errorKind=version', async () => {
    const root = await copyTypical('pbr-studio-v2');
    await writeLegalV2(root);
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as PublishEnvelope).ok, '合法 v2 必须能真实打开').toBe(true);

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const response = await api(server, 'POST', '/api/publish', { body: {} });

        // HTTP 层：202 接受 + taskId（服务端 readProject 走 Result ok:false，不抛）。
        expect(response.status).toBe(202);
        const envelope = response.json() as PublishEnvelope;
        expect(envelope.ok).toBe(true);
        const taskId = envelope.value?.taskId ?? '';
        expect(taskId).not.toBe('');

        // 任务信封：版本门在任务内拒绝（与 internal(stage=http) 是两层，不合并）。
        const done = await sse.next(
          (event) => event.type === 'task.done' && event['taskId'] === taskId,
        );
        expect(done['ok']).toBe(false);
        expect(done['errorKind']).toBe('version');
        // 失败 task.done 的当前实现形状（无 publish 标记、无 artifacts）。
        expect(Object.keys(done).sort()).toEqual(['errorKind', 'ok', 'taskId', 'type']);

        // 五轴：version 在取锁前拒绝——源零变化、无产物、无锁、无 Git。
        expectRejectedAxes(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  });

  it('S-ST-FV-A 未来版本（先打开 v1 再外部改盘，时点：open 后 publish 前）：202 + task.done version', async () => {
    const root = await copyTypical('pbr-studio-fv-a');
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as PublishEnvelope).ok).toBe(true);

      // 精确时点：**先合法打开 v1**，然后外部把 project.json 改写成未来输入
      // （只声称「未来输入」，不声称通过不存在的 v3 schema）。
      await writeFile(
        join(root, 'project.json'),
        JSON.stringify({ schemaVersion: 3, note: 'future-version-input' }),
        'utf8',
      );

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const response = await api(server, 'POST', '/api/publish', { body: {} });
        expect(response.status).toBe(202);
        const taskId = (response.json() as PublishEnvelope).value?.taskId ?? '';
        expect(taskId).not.toBe('');

        const done = await sse.next(
          (event) => event.type === 'task.done' && event['taskId'] === taskId,
        );
        expect(done['ok']).toBe(false);
        expect(done['errorKind']).toBe('version');

        expectRejectedAxes(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  });

  it('S-ST-FV-B 对照：未来版本先改盘再 open → open 门在前（diagnostics/schema_too_new），未打开时 publish 是 not-a-project', async () => {
    const root = await copyTypical('pbr-studio-fv-b');
    // 精确时点：改盘发生在任何服务启动之前——与 S-ST-FV-A 的「先开后改」分列。
    await writeFile(
      join(root, 'project.json'),
      JSON.stringify({ schemaVersion: 3, note: 'future-version-input' }),
      'utf8',
    );
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect(opened.status).toBe(200);
      const openEnvelope = opened.json() as {
        ok: boolean;
        errorKind?: string;
        diagnostics?: readonly { code: string; params?: Record<string, unknown> }[];
      };
      expect(openEnvelope.ok).toBe(false);
      expect(openEnvelope.errorKind).toBe('diagnostics');
      expect(openEnvelope.diagnostics?.[0]).toMatchObject({
        code: 'project.schema_too_new',
        severity: 'error',
        params: { found: 3, supported: 2 },
      });

      // 未打开（activeRoot 为 null）时发布入口是 not-a-project：这是「open 门在前」
      // 的对照事实，不代替 S-ST-FV-A 的真实 publish 观察。
      const publish = await api(server, 'POST', '/api/publish', { body: {} });
      expect(publish.status).toBe(200);
      const envelope = publish.json() as PublishEnvelope;
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('precondition');
      expect(envelope.precondition).toEqual({ reason: 'not-a-project' });
      expect(envelope.value?.taskId).toBeUndefined();
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('POST /api/publish：坏 JSON / 形状非法 → HTTP 层 internal(stage=http)，无任务', () => {
  /**
   * 先合法打开 v1（open 需要可读项目），再外部破坏 project.json（精确时点），
   * 然后 POST /api/publish：`startPublish` 锁外 `readProject` 抛
   * `ProjectFileError` → `handleRequest` 兜底信封。SSE「未发任务事件」的观察是
   * **有限窗口**（约 400ms）：没有 taskId，无法按 id 等待。
   */
  async function publishAfterCorrupt(
    name: string,
    corrupt: (root: string) => Promise<void>,
  ): Promise<void> {
    const root = await copyTypical(name);
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as PublishEnvelope).ok).toBe(true);

      // 精确时点：open 成功之后、publish 之前，外部破坏盘面。
      await corrupt(root);

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const response = await api(server, 'POST', '/api/publish', { body: {} });

        expect(response.status).toBe(200);
        const envelope = response.json() as PublishEnvelope;
        // 兜底信封的当前形状：仅三个键，无 taskId、无信封头。
        expect(Object.keys(envelope).sort()).toEqual(['errorKind', 'ok', 'params']);
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('internal');
        expect(envelope.params).toEqual({ stage: 'http' });

        // 有限观察窗口（约 400ms）：HTTP 层失败不得提交任何任务。
        await sleep(400);
        expect(
          sse.events().filter((event) => event.type.startsWith('task.')),
          'HTTP 层失败不应产生任何任务事件（有限窗口观察）',
        ).toEqual([]);

        // 五轴：读盘抛错在取锁前——源零变化（含坏 project.json 自身）、无产物、无锁。
        expectRejectedAxes(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  }

  it('S-ST-BJ 坏 JSON（先打开 v1 再破坏）：HTTP 200 internal(stage=http)，无 taskId', async () => {
    await publishAfterCorrupt('pbr-studio-bj', async (root) => {
      await writeFile(join(root, 'project.json'), '{ broken json', 'utf8');
    });
  });

  it('S-ST-IS 合法 JSON 但形状非法（schemaVersion=1）：同层 internal(stage=http)', async () => {
    await publishAfterCorrupt('pbr-studio-is', async (root) => {
      await writeFile(
        join(root, 'project.json'),
        JSON.stringify({ schemaVersion: 1, site: {} }),
        'utf8',
      );
    });
  });
});

/** 痕迹轴备忘（据实）：服务端兜底信封的人类描述直接写 `process.stderr`
 * （apps/studio/src/server/index.ts 的 handleRequest catch），测试不拦截全局流，
 * 描述文本随测试输出可见；本文件不断言其内容。 */

describe('snapshot/diffOf 助手自证（目录集合盲区回归）', () => {
  /**
   * 本例只自证**测试助手自身**（快照与差分函数），不触产品与服务、不构成产品红绿：
   * 在文件字节完全不变的前提下，空目录的新增与删除都必须被 diffOf 检出——
   * 主对话验收 R1 的负向探针证明旧助手漏检，这里是修复后的最小可复现反例。
   */
  it('文件字节不变时，空目录新增与删除均被检出（含嵌套空目录）', () => {
    const dir = freshDirSync('pbr-helper-proof-studio');
    writeFileSync(join(dir, 'a.txt'), 'payload', 'utf8');

    const before = snapshot(dir);
    expect(before.get('a.txt')).toBeDefined();

    // 同一文件字节下新增空目录（两级）：added 恰含两条目录路径。
    mkdirSync(join(dir, 'unintended-empty', 'nested'), { recursive: true });
    const withEmptyDir = snapshot(dir);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('payload');
    expect(diffOf(before, withEmptyDir).added).toEqual([
      'unintended-empty',
      'unintended-empty/nested',
    ]);
    expect(diffOf(before, withEmptyDir).changed).toEqual([]);
    expect(diffOf(before, withEmptyDir).removed).toEqual([]);

    // 再删除该空目录：与「含目录快照」差分，removed 恰含同两条路径，文件字节仍不变。
    rmSync(join(dir, 'unintended-empty'), { recursive: true });
    const afterRemoval = snapshot(dir);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('payload');
    const removalDiff = diffOf(withEmptyDir, afterRemoval);
    expect(removalDiff.added).toEqual([]);
    expect(removalDiff.changed).toEqual([]);
    expect(removalDiff.removed).toEqual(['unintended-empty', 'unintended-empty/nested']);

    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  });
});

/** freshDir 的同步版：本自证例需要同步建仓外唯一临时目录。 */
function freshDirSync(name: string): string {
  const base = join(tmpdir(), 'psb-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `studio-server-${name}-`));
  assertNoGitAncestor(dir);
  return dir;
}
