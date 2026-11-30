/**
 * GET /api/publish-record 的读路径（studio-http.md §3）。
 *
 * 只读投影：`publish-record.json` 是发布留档（build-output.md §10 的字段），这里原样
 * 带回，只做一处加工——`blocking[].origin` 按 ADR-0054 §2.2-4 经**全仓唯一推断函数**
 * 补齐（旧记录缺字段时按 `code` 推断），其余不做加工——形状的权威在 `build-output.md`，
 * 真相在各语言目录的 `site-manifest.json`；记录坏了按「没有发布过」处理（与 `skill-cli`
 * 的 `readPublishRecord` 同一口径，但这里是**读全量记录**，不只是 publishId 锚点）。
 *
 * 取哪份：一次发布把所有声明语言一起写（§5.4 缺省全量），各语言记录的 `publishId`
 * 相同，按 `project.site.locales` 顺序取第一份存在的即可。
 */

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { inferBlockingOrigin } from '@psb/skill-cli';

import { PROJECT_FILE_NAME, readProjectDocument } from '@psb/project-io';

import { failureOf, ioFailure, schemaFailure, type ServiceResult } from './state.js';

/**
 * `publish-record.json` 的形状（build-output.md §10，与 skill-cli 侧同源）。
 *
 * 这里不 import `skill-cli/commands/publish.js` 的类型：那个模块 import 了 git-service
 * 与模板加载（发布命令的完整依赖），读路径只要形状——按结构声明，字段表以契约为准。
 */
export interface PublishRecordValue {
  readonly publishId: string;
  readonly buildId: string;
  readonly publishedAt: string;
  readonly previousPublishId: string | null;
  readonly manifestDigest: string;
  readonly blocking: readonly {
    readonly code: string;
    readonly pageId: string;
    readonly target: 'page' | 'work';
    readonly decision: 'exclude' | 'revalidate';
    readonly origin: 'user' | 'rule';
  }[];
  readonly excluded: readonly {
    readonly kind: 'page' | 'work';
    readonly id: string;
    readonly code: string;
  }[];
}

/** 读取最近一次发布记录；项目没打开 / dist 没有 / 记录损坏的区分见返回分支。 */
export async function readLatestPublishRecord(root: string): Promise<
  ServiceResult<
    PublishRecordValue & {
      /** 记录来自哪个语言的产物目录（一次发布各语言等价，展示用）。 */
      readonly locale: string;
    }
  >
> {
  const project = await readProjectDocument(root);
  if (!project.ok) {
    return schemaFailure(PROJECT_FILE_NAME, {
      issues: [{ code: 'schema.invalid', path: [PROJECT_FILE_NAME] }],
    });
  }
  for (const locale of project.value.value.site.locales) {
    const file = join(root, 'dist', locale, 'publish-record.json');
    if (!existsSync(file)) {
      continue;
    }
    try {
      const raw: unknown = JSON.parse(await readFile(file, 'utf8'));
      if (isPublishRecord(raw)) {
        return { ok: true, value: { ...withInferredBlockingOrigin(raw), locale } };
      }
      // 字段形状不对 = 损坏的留档：与「没有记录」同语义（记录不是真相源）。
      return notFound();
    } catch (error) {
      if (error instanceof SyntaxError) {
        return notFound();
      }
      return ioFailure(error);
    }
  }
  return notFound();
}

/**
 * `blocking[].origin` 的读取归一（ADR-0054 §2.2-4）：字段缺失或词表外的旧记录，按
 * `code` 经全仓唯一推断补齐；新记录原样透传。`excluded[]` 不加 `origin`（§2.2-3）。
 * 畸形记录（blocking 不是数组）按原样带回，与「字段照抄不判」的既有口径一致。
 */
function withInferredBlockingOrigin(record: PublishRecordValue): PublishRecordValue {
  const blocking: unknown = record.blocking;
  if (!Array.isArray(blocking)) {
    return record;
  }
  return {
    ...record,
    blocking: (blocking as PublishRecordValue['blocking']).map((item) => {
      if (item.origin === 'user' || item.origin === 'rule') {
        return item;
      }
      const code = typeof item.code === 'string' ? item.code : '';
      return { ...item, origin: inferBlockingOrigin(code) };
    }),
  };
}

function notFound() {
  return failureOf({
    errorKind: 'precondition',
    precondition: { reason: 'not-found' },
  });
}

/** 只验「能当记录用」的最小形状：publishId 是字段表的锚点，其余字段照抄不判。 */
function isPublishRecord(value: unknown): value is PublishRecordValue {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record['publishId'] === 'string' && record['publishId'].length > 0;
}
