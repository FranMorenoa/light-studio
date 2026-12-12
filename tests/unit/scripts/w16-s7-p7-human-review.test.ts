/**
 * W16 S7 P7 人工视觉审阅记录：生成器与记录格式核心的单元测试（零 mock，全部真实文件）。
 *
 * 覆盖三层：
 *   1. 生成数据：133 = 101（85 适配 + 16 拒收）+ 32；指纹独立复算；P6 只读；registry 不变；
 *   2. 记录格式：空模板 133 项全未审阅、往返、以及 18 类坏输入逐条拒绝；
 *   3. 页面：零远程、零字体、零 HTML 注入面、零禁词、内嵌数据转义、幂等与越界拒绝。
 *
 * 边界：视觉观察的「人工结论」不在这里产生，也不由任何断言代填；本文件只证明工具行为。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import * as generator from '../../../scripts/w16-s7-p7-human-review.mjs';
import type {
  P7Core,
  P7Expected,
  P7Record,
  P7Validation,
} from '../../../scripts/w16-s7-p7-human-review.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TMP_ROOT = join(REPO_ROOT, 'tests', '.tmp');
const CROSS_INDEX = join(
  REPO_ROOT,
  'apps',
  'site-runtime',
  'review-assets',
  'w16-s7-p6-asset-review',
  'cross-index.json',
);
const P6_PAGE = join(
  REPO_ROOT,
  'apps',
  'site-runtime',
  'review-assets',
  'w16-s7-p6-asset-review',
  'index.html',
);
const REGISTRY = join(
  REPO_ROOT,
  'apps',
  'site-runtime',
  'style-families',
  'black-gold',
  'family.json',
);

function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function get<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`缺少${what}`);
  return value;
}

function loadCore(): P7Core {
  const source = readFileSync(join(REPO_ROOT, 'scripts', 'w16-s7-p7-page-core.js'), 'utf8');
  const sandbox: Record<string, unknown> = {};
  runInNewContext(source, sandbox, { filename: 'w16-s7-p7-page-core.js' });
  const core = sandbox['PsbP7Core'];
  if (core === undefined) throw new Error('核心未挂载到 globalThis.PsbP7Core');
  return core as P7Core;
}

const HAS_REVIEW_ASSETS =
  existsSync(CROSS_INDEX) && existsSync(P6_PAGE) && existsSync(generator.DEFAULT_OUT_DIR);

const core = loadCore();
let built!: ReturnType<typeof generator.buildReviewData>;
let data!: NonNullable<ReturnType<typeof generator.buildReviewData>['data']>;
let outputs!: ReturnType<typeof generator.buildOutputs>['outputs'];
let pageChecks!: ReturnType<typeof generator.buildOutputs>['pageChecks'];
let expected!: P7Expected;

function templateRecord(): P7Record {
  const template = built.template;
  if (!template) throw new Error('缺少空记录模板');
  return structuredClone(template);
}

function codes(result: P7Validation): string[] {
  return result.errors.map((entry) => entry.code);
}

function mutate(mutator: (record: P7Record) => void): P7Record {
  const record = templateRecord();
  mutator(record);
  return record;
}

function recount(record: P7Record): void {
  record.counts = core.countStatuses(record.observations);
}

function pageHtml(): string {
  return get(outputs[0], 'index.html').bytes.toString('utf8');
}

describe.skipIf(!HAS_REVIEW_ASSETS)('W16 S7 P7（本地 review-assets 归档存在时运行）', () => {
  let tmpDir = '';

  beforeAll(() => {
    built = generator.buildReviewData();
    data = get(built.data ?? undefined, '生成数据');
    ({ outputs, pageChecks } = generator.buildOutputs(built));
    expected = {
      phase: data.phase,
      baseline: data.baseline,
      objects: data.objects.map((object) => ({ id: object.id, kind: object.kind })),
    };
    mkdirSync(TMP_ROOT, { recursive: true });
    tmpDir = mkdtempSync(join(TMP_ROOT, 'p7-ut-'));
  });

  afterAll(() => {
    if (tmpDir !== '' && existsSync(tmpDir)) {
      try {
        rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // 清理失败不影响断言结论；目录在 tests/.tmp 下，已被 git 与 vitest 双排除。
      }
    }
  });

  describe('生成数据：133 个审阅对象与基线指纹', () => {
    it('生成校验零失败，且数量为 101（85+16）+ 32', () => {
      expect(built.checks.failures).toEqual([]);
      expect(pageChecks.failures).toEqual([]);
      expect(built.checks.list.length).toBeGreaterThan(1000);
      expect(data.counts).toEqual({
        total: 133,
        blocks: 101,
        adapted: 85,
        rejected: 16,
        images: 32,
      });
      expect(data.objects).toHaveLength(133);
      expect(data.objects.filter((o) => o.kind === 'block')).toHaveLength(101);
      expect(data.objects.filter((o) => o.kind === 'image')).toHaveLength(32);
      expect(data.objects.filter((o) => o.blockStatus === 'adapted')).toHaveLength(85);
      expect(data.objects.filter((o) => o.blockStatus === 'rejected')).toHaveLength(16);
    });

    it('对象 ID 唯一、格式合法、块在前图在后', () => {
      const ids = data.objects.map((object) => object.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids)
        expect(id).toMatch(/^(?:block:[a-z0-9][a-z0-9-]*|image:[A-Z0-9]{16,32})$/);
      expect(ids[0]).toBe('block:fp-new-01');
      expect(ids[101]).toMatch(/^image:/);
    });

    it('16 个拒收项零预览、处置为保持拒收；85 个适配项三帧齐全', () => {
      for (const object of data.objects) {
        if (object.kind !== 'block') continue;
        if (object.blockStatus === 'rejected') {
          expect(object.previews).toBeNull();
          expect(object.rejection).not.toBeNull();
          expect(object.disposition).toEqual(
            expect.objectContaining({ decision: 'keep-rejected' }),
          );
        } else {
          expect(object.previews).not.toBeNull();
          expect(get(object.previews ?? undefined, '预览').original.href).toMatch(/\/index\.html$/);
          expect(get(object.previews ?? undefined, '预览').adapted).toMatch(/\/index\.html$/);
          expect(get(object.previews ?? undefined, '预览').derived).toMatch(/\/index\.html$/);
          for (const rel of [
            get(object.previews ?? undefined, '预览').original.href,
            get(object.previews ?? undefined, '预览').adapted,
            get(object.previews ?? undefined, '预览').derived,
          ]) {
            expect(existsSync(join(REPO_ROOT, ...rel.split('/')))).toBe(true);
          }
        }
      }
    });

    it('审计事实保持：许可 unknown / 来源 declared-only / 生产 blocked / 人工视觉未做', () => {
      for (const object of data.objects) {
        if (object.kind !== 'block') continue;
        const facts = get(object.facts ?? undefined, '事实块');
        expect(facts.license).toBe('unknown');
        expect(facts.designOrigin).toBe('declared-only');
        expect(facts.productionAdmission).toBe('blocked');
        expect(['not-executed', 'automated-pixel-pair-sampled-not-manual']).toContain(
          facts.humanSourceVisual,
        );
      }
    });

    it('objectsDigest 与 crossIndexSha256 可独立复算', () => {
      const lines = data.objects
        .slice()
        .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
        .map((object) => `${object.id}\u0000${object.subjectSha}\n`)
        .join('');
      expect(sha256(lines)).toBe(data.baseline.objectsDigest);
      expect(sha256(readFileSync(CROSS_INDEX))).toBe(data.baseline.crossIndexSha256);

      const sample = get(
        data.objects.find((object) => object.id === 'block:fp-new-03'),
        'fp-new-03',
      );
      const shas = get(sample.shas ?? undefined, 'sha 集');
      const recomputed = Object.keys(shas)
        .sort()
        .map((key) => `${key}=${shas[key]}`)
        .join(';');
      expect(recomputed).toBe(sample.subjectSha);
    });

    it('绑定继承基线 3,159 文件 / 737f47b4…', () => {
      expect(data.baseline.inherited).toEqual({
        files: 3159,
        aggregate: '737f47b4c2ca0a688c4e3ac4e1fb5a0aef66b0d9e542f2f9cfa71622706314eb',
      });
      expect(generator.INHERITED_BASELINE.files).toBe(3159);
    });

    it('生产 registry 未被触碰：quarantined / 0/0/0，指纹一致', () => {
      const bytes = readFileSync(REGISTRY);
      expect(sha256(bytes)).toBe(
        'cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6',
      );
      const registry = JSON.parse(bytes.toString('utf8')) as {
        blocks: unknown[];
        compositions: unknown[];
        fonts: unknown[];
        provenance: { status: string };
      };
      expect(registry.provenance.status).toBe('quarantined');
      expect(registry.blocks).toHaveLength(0);
      expect(registry.compositions).toHaveLength(0);
      expect(registry.fonts).toHaveLength(0);
      expect(data.source.registry).toEqual(
        expect.objectContaining({
          provenanceStatus: 'quarantined',
          blocks: 0,
          compositions: 0,
          fonts: 0,
        }),
      );
    });

    it('P6 交叉索引与审阅页在生成前后零改动', () => {
      const before = {
        cross: sha256(readFileSync(CROSS_INDEX)),
        page: sha256(readFileSync(P6_PAGE)),
      };
      const again = generator.buildReviewData();
      expect(again.checks.failures).toEqual([]);
      expect(sha256(readFileSync(CROSS_INDEX))).toBe(before.cross);
      expect(sha256(readFileSync(P6_PAGE))).toBe(before.page);
      expect(before.cross).toBe(data.baseline.crossIndexSha256);
    });

    it('32 张示例图副本逐字节等于 P6 登记指纹', () => {
      for (const object of data.objects) {
        if (object.kind !== 'image') continue;
        const rel = get(object.imageRel ?? undefined, '示例图路径');
        const bytes = readFileSync(join(REPO_ROOT, ...rel.split('/')));
        expect(sha256(bytes)).toBe(object.derivedSha256);
        expect(bytes.length).toBe(object.derivedBytes);
      }
    });
  });

  describe('记录格式：空模板与往返', () => {
    it('模板 133 项全部未审阅、零备注、零观察时间', () => {
      const template = templateRecord();
      expect(template.format).toBe(generator.RECORD_FORMAT);
      expect(template.schemaVersion).toBe(1);
      expect(template.createdAt).toBeNull();
      expect(template.updatedAt).toBeNull();
      expect(template.reviewer).toBe('');
      expect(template.observations).toHaveLength(133);
      expect(template.counts).toEqual({
        'not-reviewed': 133,
        'looks-consistent': 0,
        'issue-found': 0,
        'cannot-determine': 0,
      });
      for (const observation of template.observations) {
        expect(observation.status).toBe('not-reviewed');
        expect(observation.note).toBe('');
        expect(observation.observedAt).toBeNull();
      }
      expect(core.validateRecord(template, expected).ok).toBe(true);
    });

    it('模板可直接被解析器读回（导入路径与模板同一套校验）', () => {
      const text = core.serializeRecord(templateRecord());
      const parsed = core.parseRecordText(text, expected);
      expect(parsed.ok).toBe(true);
      expect(parsed.record).not.toBeNull();
      expect(parsed.summary?.counts['not-reviewed']).toBe(133);
      expect(text.endsWith('\n')).toBe(true);
    });

    it('填写状态与中文备注后往返一致，计数同步', () => {
      const record = templateRecord();
      const first = get(record.observations[0], '第一项');
      const second = get(record.observations[1], '第二项');
      first.status = 'looks-consistent';
      first.note = '原稿与适配稿的标题层级看起来一致；卡片间距也接近。';
      first.observedAt = '2026-11-18T03:10:00.000Z';
      second.status = 'issue-found';
      second.note = '派生稿的图标比原稿小一圈。';
      second.observedAt = '2026-11-18T03:11:00.000Z';
      recount(record);

      const text = core.serializeRecord(record);
      const parsed = core.parseRecordText(text, expected);
      expect(parsed.ok).toBe(true);
      const back = get(parsed.record ?? undefined, '解析后的记录');
      expect(back.counts).toEqual({
        'not-reviewed': 131,
        'looks-consistent': 1,
        'issue-found': 1,
        'cannot-determine': 0,
      });
      const restoredFirst = get(
        back.observations.find((entry) => entry.objectId === first.objectId),
        '第一项',
      );
      expect(restoredFirst).toEqual(first);
    });

    it('序列化按 objectId 排序，重复导出逐字节一致', () => {
      const record = templateRecord();
      record.observations.reverse();
      recount(record);
      const once = core.serializeRecord(record);
      const twice = core.serializeRecord(core.sortedRecord(record));
      expect(twice).toBe(once);
      const ids = (JSON.parse(once) as P7Record).observations.map((entry) => entry.objectId);
      expect(ids).toEqual([...ids].sort());
    });

    it('备注里的 HTML/脚本片段原样保留为文本，不做解释也不丢失', () => {
      const record = templateRecord();
      const target = get(record.observations[10], '目标项');
      target.note = '<img src=x onerror=alert(1)> 与 </script><script>alert(2)</script>';
      recount(record);
      const parsed = core.parseRecordText(core.serializeRecord(record), expected);
      expect(parsed.ok).toBe(true);
      const restored = get(
        get(parsed.record ?? undefined, '记录').observations.find(
          (e) => e.objectId === target.objectId,
        ),
        '目标项',
      );
      expect(restored.note).toBe(target.note);
    });

    it('四种状态与中文标签一一对应，且不含批准语义', () => {
      expect(core.STATUSES).toEqual([
        'not-reviewed',
        'looks-consistent',
        'issue-found',
        'cannot-determine',
      ]);
      expect(Object.keys(core.STATUS_LABELS)).toEqual(core.STATUSES);
      expect(Object.values(core.STATUS_LABELS)).toEqual([
        '未审阅',
        '看起来一致',
        '发现问题',
        '无法判断',
      ]);
      for (const value of [...core.STATUSES, ...Object.values(core.STATUS_LABELS)]) {
        expect(value.toLowerCase()).not.toContain('approved');
        expect(value.toLowerCase()).not.toContain('production-ready');
      }
    });
  });

  describe('导入校验：坏输入必须整体拒绝', () => {
    it('非法 JSON', () => {
      const result = core.parseRecordText('{ not json', expected);
      expect(result.ok).toBe(false);
      expect(codes(result)).toContain('record.json-invalid');
    });

    it('根不是对象', () => {
      const result = core.validateRecord([], expected);
      expect(result.ok).toBe(false);
      expect(codes(result)).toContain('record.not-object');
    });

    it('未知顶层字段与缺失顶层字段', () => {
      const unknown = mutate((record) => {
        (record as unknown as Record<string, unknown>)['extra'] = true;
      });
      expect(codes(core.validateRecord(unknown, expected))).toContain('record.unknown-key');

      const missing = mutate((record) => {
        delete (record as unknown as Record<string, unknown>)['counts'];
      });
      expect(codes(core.validateRecord(missing, expected))).toContain('record.missing-key');
    });

    it('格式名与 schemaVersion 不符', () => {
      const wrongFormat = mutate((record) => {
        record.format = 'something-else';
      });
      expect(codes(core.validateRecord(wrongFormat, expected))).toContain('record.format-mismatch');

      const wrongVersion = mutate((record) => {
        record.schemaVersion = 2;
      });
      expect(codes(core.validateRecord(wrongVersion, expected))).toContain(
        'record.schema-version-unsupported',
      );
    });

    it('基线指纹：继承聚合、交叉索引、对象摘要、对象计数四类不符全部拒绝', () => {
      const aggregate = mutate((record) => {
        record.baseline.inherited.aggregate = 'f'.repeat(64);
      });
      expect(codes(core.validateRecord(aggregate, expected))).toContain('record.baseline-mismatch');

      const cross = mutate((record) => {
        record.baseline.crossIndexSha256 = 'a'.repeat(64);
      });
      expect(codes(core.validateRecord(cross, expected))).toContain('record.baseline-mismatch');

      const digest = mutate((record) => {
        record.baseline.objectsDigest = 'b'.repeat(64);
      });
      expect(codes(core.validateRecord(digest, expected))).toContain('record.baseline-mismatch');

      const count = mutate((record) => {
        record.baseline.objects.total = 132;
      });
      expect(codes(core.validateRecord(count, expected))).toContain('record.baseline-mismatch');
    });

    it('缺项：少一个对象', () => {
      const record = mutate((value) => {
        value.observations.pop();
      });
      recount(record);
      const result = core.validateRecord(record, expected);
      expect(result.ok).toBe(false);
      expect(codes(result)).toContain('record.object-missing');
    });

    it('额外项：多一个不属于本批次的对象', () => {
      const record = mutate((value) => {
        const copy = structuredClone(get(value.observations[0], '第一项'));
        copy.objectId = 'block:not-in-this-batch';
        value.observations.push(copy);
      });
      recount(record);
      expect(codes(core.validateRecord(record, expected))).toContain('record.object-unknown');
    });

    it('重复 ID：同一对象出现两次', () => {
      const record = mutate((value) => {
        value.observations.push(structuredClone(get(value.observations[0], '第一项')));
      });
      recount(record);
      expect(codes(core.validateRecord(record, expected))).toContain('record.object-duplicate');
    });

    it('对象类型与 ID 前缀不一致', () => {
      const record = mutate((value) => {
        const image = get(
          value.observations.find((entry) => entry.objectId.startsWith('image:')),
          '示例图项',
        );
        image.kind = 'block';
      });
      expect(codes(core.validateRecord(record, expected))).toContain('record.object-kind-mismatch');
    });

    it('状态不在允许集合内', () => {
      const record = mutate((value) => {
        get(value.observations[0], '第一项').status = 'approved';
      });
      recount(record);
      expect(codes(core.validateRecord(record, expected))).toContain('record.status-invalid');
    });

    it('备注类型或长度不合法', () => {
      const notString = mutate((value) => {
        (get(value.observations[0], '第一项') as unknown as { note: number }).note = 42;
      });
      expect(codes(core.validateRecord(notString, expected))).toContain('record.note-invalid');

      const tooLong = mutate((value) => {
        get(value.observations[0], '第一项').note = 'x'.repeat(core.NOTE_MAX + 1);
      });
      expect(codes(core.validateRecord(tooLong, expected))).toContain('record.note-invalid');
    });

    it('观察时间不是 ISO-8601', () => {
      const record = mutate((value) => {
        get(value.observations[0], '第一项').observedAt = '2026-11-18';
      });
      expect(codes(core.validateRecord(record, expected))).toContain('record.timestamp-invalid');
    });

    it('counts 与观测不一致', () => {
      const record = mutate((value) => {
        value.counts['not-reviewed'] = 132;
      });
      expect(codes(core.validateRecord(record, expected))).toContain('record.counts-mismatch');
    });

    it('reviewer 超长', () => {
      const record = mutate((value) => {
        value.reviewer = 'x'.repeat(core.REVIEWER_MAX + 1);
      });
      expect(codes(core.validateRecord(record, expected))).toContain('record.reviewer-invalid');
    });

    it('观测项字段集不完整', () => {
      const record = mutate((value) => {
        delete (get(value.observations[0], '第一项') as unknown as Record<string, unknown>)['kind'];
      });
      expect(codes(core.validateRecord(record, expected))).toContain('record.observation-invalid');
    });

    it('observations 不是数组', () => {
      const record = mutate((value) => {
        (value as unknown as Record<string, unknown>)['observations'] = {};
      });
      expect(codes(core.validateRecord(record, expected))).toContain('record.observations-invalid');
    });
  });

  describe('页面：离线、无字体、无注入面、无禁词', () => {
    it('三份产物齐全，且真实输出目录与重生成逐字节一致', () => {
      expect(outputs.map((output) => output.rel).slice(0, 3)).toEqual([
        'index.html',
        'review-record.schema.json',
        'review-record.template.json',
      ]);
      const previews = outputs.filter((output) => output.rel.startsWith('previews/'));
      expect(previews).toHaveLength(255);
      for (const preview of previews) {
        const html = preview.bytes.toString('utf8');
        expect(html).toContain('Content-Security-Policy');
        expect(html).toContain('<link rel="stylesheet"');
        expect(html).toContain('w16-s7-p6-asset-review/sample-images/');
        expect(html).not.toMatch(/\son[a-z]+\s*=/i);
        expect(html).not.toContain('{{');
      }
      const verify = generator.verifyOutputs(generator.DEFAULT_OUT_DIR, outputs);
      expect(verify).toEqual({ missing: [], different: [], extra: [] });
    });

    it('页面内嵌全部 133 个 ID，且只有 3 个内联 script（数据/核心/UI）', () => {
      const html = pageHtml();
      for (const object of data.objects) expect(html).toContain(object.id);
      expect(html.match(/<script/g) ?? []).toHaveLength(3);
      expect(html.match(/<\/script>/g) ?? []).toHaveLength(3);
      expect(html).toContain('type="application/json"');
    });

    it('零远程 URL、零字体引用、零网络调用、零 HTML 注入面', () => {
      const html = pageHtml();
      expect(html).not.toMatch(/https?:\/\//);
      expect(html).not.toMatch(/@font-face|\.woff2?|\.ttf|\.otf/i);
      expect(html).not.toMatch(/fetch\s*\(|XMLHttpRequest|new Function|eval\s*\(/);
      expect(html).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
      expect(html).not.toMatch(/url\s*\(\s*['"]?https?:/);
    });

    it('页面不含 approved / production-ready（含数据与注释）', () => {
      const html = pageHtml();
      expect(html.toLowerCase()).not.toContain('approved');
      expect(html.toLowerCase()).not.toContain('production-ready');
    });

    it('页面写明边界：用户声明、许可未知、registry 隔离、保持拒收、四种中性状态', () => {
      const html = pageHtml();
      for (const label of [
        '用户声明（2026-11-17）',
        'unknown',
        'declared-only',
        'quarantined',
        '保持拒收',
        '未审阅',
        '看起来一致',
        '发现问题',
        '无法判断',
        '不是唯一副本',
        '133',
      ]) {
        expect(html).toContain(label);
      }
    });

    it('首屏用中文说明要看什么、如何记录和怎样交回', () => {
      const html = pageHtml();
      for (const text of [
        '请帮我检查设计和示例图片是否正常显示',
        '不用懂设计，也不用读英文',
        '85 项设计对比 + 32 张示例图片',
        '16 项已决定保持拒收',
        '从第一项开始',
        '不要评判设计好不好',
        '不用读懂或检查英文内容',
        '下载记录文件',
        '作为附件发回这段对话',
        '补充说明（可不看）',
      ]) {
        expect(html).toContain(text);
      }
    });

    it('首屏默认只显示 117 个需要审阅的对象，并提供直接开始按钮', () => {
      const html = pageHtml();
      expect(html).toContain('全部要看 117');
      expect(html).toContain('设计对比 85');
      expect(html).toContain('示例图片 32');
      expect(html).toContain('查看 16 项保持拒收内容（不用审阅）');
      expect(html).toContain("blockStatus: 'reviewable'");
      expect(html).toContain("document.getElementById('btnstart')");
    });

    it('页面内联核心与源文件逐字一致（页面校验 = 单测校验）', () => {
      const html = pageHtml();
      const coreSource = readFileSync(join(REPO_ROOT, 'scripts', 'w16-s7-p7-page-core.js'), 'utf8');
      expect(html).toContain(coreSource);
    });

    it('内嵌 JSON 的 < 已转义，备注不可能提前闭合 script 标签', () => {
      const html = pageHtml();
      const tagStart = html.indexOf('<script id="p7-data" type="application/json">');
      const start = html.indexOf('>', tagStart) + 1;
      const end = html.indexOf('</script>', start);
      const embedded = html.slice(start, end);
      expect(embedded.length).toBeGreaterThan(1000);
      expect(embedded).not.toContain('<');
      expect(generator.escapeJsonForHtml('{"note":"</script>"}')).not.toContain('<');
      expect(generator.escapeJsonForHtml('a\u2028b')).toContain('\\u2028');
    });

    it('schema 文档与核心常量、页面基线三处一致', () => {
      const schema = JSON.parse(get(outputs[1], 'schema').bytes.toString('utf8')) as {
        properties: {
          format: { const: string };
          schemaVersion: { const: number };
          baseline: { properties: { inherited: { properties: { aggregate: { const: string } } } } };
          observations: {
            minItems: number;
            maxItems: number;
            items: { properties: { status: { enum: string[] }; note: { maxLength: number } } };
          };
        };
        'x-objects-digest': { value: string };
      };
      expect(schema.properties.format.const).toBe(generator.RECORD_FORMAT);
      expect(schema.properties.schemaVersion.const).toBe(1);
      expect(schema.properties.baseline.properties.inherited.properties.aggregate.const).toBe(
        data.baseline.inherited.aggregate,
      );
      expect(schema.properties.observations.minItems).toBe(133);
      expect(schema.properties.observations.maxItems).toBe(133);
      expect(schema.properties.observations.items.properties.status.enum).toEqual(core.STATUSES);
      expect(schema.properties.observations.items.properties.note.maxLength).toBe(core.NOTE_MAX);
      expect(schema['x-objects-digest'].value).toBe(data.baseline.objectsDigest);
    });

    it('模板产物与内置模板逐字节一致，且 133 项未审阅', () => {
      const text = get(outputs[2], 'template').bytes.toString('utf8');
      const parsed = JSON.parse(text) as P7Record;
      expect(parsed.observations).toHaveLength(133);
      expect(parsed.counts['not-reviewed']).toBe(133);
      expect(`${JSON.stringify(parsed, null, 2)}\n`).toBe(text);
      expect(core.parseRecordText(text, expected).ok).toBe(true);
    });
  });

  describe('产物写入：幂等、越界拒绝、外来文件拒绝', () => {
    it('两次生成逐字节一致', () => {
      const again = generator.buildOutputs(generator.buildReviewData());
      expect(again.outputs.map((output) => output.rel)).toEqual(
        outputs.map((output) => output.rel),
      );
      for (let index = 0; index < outputs.length; index += 1) {
        expect(
          get(again.outputs[index], '重生成产物').bytes.equals(get(outputs[index], '产物').bytes),
        ).toBe(true);
      }
    });

    it('写入空目录后 verify 一致；改一个字节即被检出', () => {
      const dir = mkdtempSync(join(tmpDir, 'out-'));
      expect(generator.writeOutputs(dir, outputs)).toBe(258);
      expect(generator.verifyOutputs(dir, outputs)).toEqual({
        missing: [],
        different: [],
        extra: [],
      });

      const target = join(dir, 'index.html');
      writeFileSync(target, Buffer.concat([readFileSync(target), Buffer.from('x')]));
      expect(generator.verifyOutputs(dir, outputs).different).toEqual(['index.html']);
    });

    it('输出路径越界与外来文件都被拒绝', () => {
      const dir = mkdtempSync(join(tmpDir, 'guard-'));
      expect(() =>
        generator.writeOutputs(dir, [{ rel: '../evil.html', bytes: Buffer.from('x') }]),
      ).toThrow(/越界/);

      writeFileSync(join(dir, 'foreign.txt'), 'x');
      expect(() => generator.writeOutputs(dir, outputs)).toThrow(/非本生成器/);
    });
  });
});
