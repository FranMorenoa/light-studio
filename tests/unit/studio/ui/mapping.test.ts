/**
 * U-：Diagnostic → DiagnosisView 的映射（P-Q07：映射落在 apps/studio）。
 * 断言 code 查表插值、target 标签、evidence 透传与缺键回退。
 */
import { afterEach, describe, expect, it } from 'vitest';

import { setUiLanguage } from '../../../../apps/studio/src/ui/app/messages.js';
import { toDiagnosisViews } from '../../../../apps/studio/src/ui/data/mapping.js';
import type { AppDiagnostic } from '../../../../apps/studio/src/ui/data/types.js';

const COVER_DIAGNOSTIC: AppDiagnostic = {
  code: 'work.cover_not_in_members',
  severity: 'error',
  params: { workId: '01WORK', coverAssetId: '01ASSET' },
  target: { kind: 'work', id: '01WORK' },
  evidence: { path: 'content/works/cover.md', range: [12, 15] },
};

describe('toDiagnosisViews', () => {
  afterEach(() => {
    setUiLanguage('zh-CN');
  });
  it('按 code 查表拼 message，params 原样进占位符', () => {
    const [view] = toDiagnosisViews([COVER_DIAGNOSTIC]);
    expect(view?.message).toBe('组照封面不在成员里（封面素材 01ASSET）');
    expect(view?.severity).toBe('error');
  });

  it('targetLabel = 实体名 + id（diagnostics.md §5 的 kind 清单）', () => {
    const [view] = toDiagnosisViews([COVER_DIAGNOSTIC]);
    expect(view?.targetLabel).toBe('作品 01WORK');
  });

  it('address target 显示「地址 <locale:slug>」', () => {
    const [view] = toDiagnosisViews([
      {
        code: 'address.too_long',
        severity: 'error',
        params: { slug: 'spring-collection', length: 63, max: 60 },
        target: { kind: 'address', id: 'zh-CN:spring-collection' },
      },
    ]);
    expect(view?.targetLabel).toBe('地址 zh-CN:spring-collection');
    expect(view?.message).toContain('63');
    expect(view?.message).toContain('60');
  });

  it('数组型 params 用顿号串接（M07-R05 列出全部位置）', () => {
    const [view] = toDiagnosisViews([
      {
        code: 'address.duplicate',
        severity: 'error',
        params: { locale: 'zh-CN', slug: 'home', count: 2, ids: ['01A', '01B'] },
        target: { kind: 'address', id: 'zh-CN:home' },
      },
    ]);
    expect(view?.message).toContain('01A、01B');
  });

  it('缺文案的 code 回 code 本身，不编句子', () => {
    const [view] = toDiagnosisViews([
      {
        code: 'template.contract_version_mismatch',
        severity: 'error',
        params: {},
        target: { kind: 'project', id: 'project.json' },
      },
    ]);
    expect(view?.message).toBe('template.contract_version_mismatch');
  });

  it('evidence.path 透传给 DiagnosisView；无 evidence 时省略字段', () => {
    const views = toDiagnosisViews([
      COVER_DIAGNOSTIC,
      {
        code: 'page.nav_missing_translation',
        severity: 'warning',
        params: { navIndex: 1, locale: 'en', pageId: '01PAGE' },
        target: { kind: 'project', id: 'project.json' },
      },
    ]);
    expect(views[0]?.evidencePath).toBe('content/works/cover.md');
    expect('evidencePath' in (views[1] ?? {})).toBe(false);
  });

  it('Stage 4 四条 block.* 诊断码映射完整，en 表无中文字符', () => {
    const diagnostics: AppDiagnostic[] = [
      {
        code: 'block.content_insufficient',
        severity: 'error',
        params: { blockId: 'grid', inputName: 'works', actual: 1, min: 3 },
        target: { kind: 'page', id: '01P' },
      },
      {
        code: 'block.empty',
        severity: 'warning',
        params: { blockId: 'hero', inputName: 'photos', mode: 'neutral-empty' },
        target: { kind: 'page', id: '01P' },
      },
      {
        code: 'block.overflow',
        severity: 'error',
        params: { blockId: 'strip', inputName: 'works', actual: 12, max: 8 },
        target: { kind: 'page', id: '01P' },
      },
      {
        code: 'block.fallback_unconfirmed',
        severity: 'error',
        params: { blockId: 'compare', inputName: 'pair', reason: 'digest-mismatch' },
        target: { kind: 'page', id: '01P' },
      },
    ];

    const zhViews = toDiagnosisViews(diagnostics);
    expect(zhViews.map((v) => v.message)).toEqual([
      '板块「grid」的输入「works」只有 1 项内容，至少需要 3 项',
      '板块「hero」的输入「photos」暂无内容（neutral-empty）',
      '板块「strip」的输入「works」有 12 项内容，超过上限 8 项',
      '板块「compare」的输入「pair」的少图展示确认尚未完成（摘要校验不匹配（文件可能被修改但未更新摘要））',
    ]);

    setUiLanguage('en');
    const enViews = toDiagnosisViews(diagnostics);
    for (const view of enViews) {
      expect(view.message).not.toMatch(/[\u4e00-\u9fff]/u);
      expect(view.message).not.toBe(view.code);
    }
  });
});
